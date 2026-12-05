"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { errorHint, fail, ForbiddenError, friendlyError, ok, type ActionResult } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requireCapability } from "@/lib/auth/require";
import { getSession } from "@/lib/auth/session";
import { decryptPii } from "@/lib/crypto/pii";
import { toCsv } from "@/lib/csv";
import type { Json } from "@/lib/database.types";
import { formatDate } from "@/lib/dates";
import { money } from "@/lib/money";
import { notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

import { firstIssue } from "../auth/schemas";
import { BuildError, computeRun, toItem, type PayrollInputs } from "./build";
import { RULE_SCHEMAS, type RuleType } from "./rules";

const uuid = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const formObject = (form: FormData) =>
  Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
const amount = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter an amount like 15000 or 15000.50");

const runPath = (id: string) => `/payroll/runs/${id}`;

/** Signed in and through two-step sign-in; the database checks the role for the rule in question. */
async function signedInAal2() {
  const session = await getSession();
  if (!session) throw new ForbiddenError("Please sign in again.");
  if (!session.aal2) throw new ForbiddenError("Two-step sign-in is required.");
  return { session, supabase: await (await import("@/lib/supabase/server")).createClient() };
}

// Runs ------------------------------------------------------------------------------------------

export async function createRun(_prev: ActionResult<string> | null, form: FormData): Promise<ActionResult<string>> {
  const v = z
    .object({
      companyId: uuid,
      month: z.string().regex(/^\d{4}-\d{2}$/, "Choose a month"),
      kind: z.enum(["regular", "off_cycle"]),
    })
    .safeParse(formObject(form));
  if (!v.success) return fail(firstIssue(v.error));
  try {
    const { supabase } = await requireCapability(v.data.companyId, "payroll.manage");
    const { data, error } = await supabase.rpc("create_payroll_run", {
      p_company: v.data.companyId,
      p_month: `${v.data.month}-01`,
      p_kind: v.data.kind,
    });
    if (error) return fail(friendlyError(error));
    revalidatePath("/payroll");
    return ok(data, "Payroll started");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

/** Gather inputs, calculate every payslip (pure functions), and store the results with their snapshot. */
export async function computePayroll(companyId: string, runId: string): Promise<ActionResult<number>> {
  try {
    const { supabase } = await requireCapability(companyId, "payroll.manage");
    const { data: blockers, error: bErr } = await supabase.rpc("payroll_blockers", { p_run: runId });
    if (bErr) return fail(friendlyError(bErr));
    if (blockers?.length)
      return fail(`Clear the ${blockers.length} blocker${blockers.length === 1 ? "" : "s"} first.`, "blockers");
    const { data, error } = await supabase.rpc("payroll_compute_inputs", { p_run: runId });
    if (error) return fail(friendlyError(error));
    const { hash, inputs } = data as unknown as { hash: string; inputs: PayrollInputs };
    const items = computeRun(inputs).map(({ built, result }) => toItem(built, result, inputs));
    const { data: count, error: sErr } = await supabase.rpc("save_payroll_compute", {
      p_run: runId,
      p_items: items as unknown as Json,
      p_inputs_hash: hash,
    });
    if (sErr) return fail(friendlyError(sErr), errorHint(sErr));
    revalidatePath(runPath(runId));
    return ok(count ?? 0, `Computed ${count} payslip${count === 1 ? "" : "s"}`);
  } catch (error) {
    if (error instanceof BuildError) return fail(error.message);
    return fail(friendlyError(error));
  }
}

type Step = "review" | "approve" | "lock";
const STEP_RPC = { review: "review_payroll_run", approve: "approve_payroll_run", lock: "lock_payroll_run" } as const;
const STEP_DONE = {
  review: "Marked reviewed",
  approve: "Payroll approved; the month is now locked",
  lock: "Payroll locked",
};

export async function advanceRun(companyId: string, runId: string, step: Step): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "payroll.manage");
    const { error } = await supabase.rpc(STEP_RPC[step], { p_run: runId });
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath(runPath(runId));
  return ok(undefined, STEP_DONE[step]);
}

export async function reopenRun(companyId: string, runId: string, reason: string): Promise<ActionResult> {
  const r = z.string().trim().min(5, "Say why (at least 5 characters)").max(500).safeParse(reason);
  if (!r.success) return fail(firstIssue(r.error));
  try {
    const { supabase } = await requireCapability(companyId, "payroll.manage");
    const { error } = await supabase.rpc("reopen_payroll_run", { p_run: runId, p_reason: r.data });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath(runPath(runId));
  return ok(undefined, "Reopened; the month is unlocked");
}

export async function markPaid(companyId: string, runId: string, paidOn: string): Promise<ActionResult> {
  if (!isoDate.safeParse(paidOn).success) return fail("Choose the date salaries were paid.");
  try {
    const { supabase } = await requireCapability(companyId, "payroll.manage");
    const { error } = await supabase.rpc("mark_payroll_paid", { p_run: runId, p_paid_on: paidOn });
    if (error) return fail(friendlyError(error));
    const { data: items } = await supabase
      .from("payroll_items")
      .select("employees(memberships(user_id)), payroll_runs(month)")
      .eq("run_id", runId);
    const users = (items ?? []).map((i) => i.employees?.memberships?.user_id).filter((u): u is string => !!u);
    const month = items?.[0]?.payroll_runs?.month;
    if (users.length && month) {
      await notify({
        companyId,
        userIds: users,
        type: "payroll.payslip_ready",
        title: `Your payslip for ${new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}T00:00:00Z`))} is ready`,
        link: "/payslips",
      });
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath(runPath(runId));
  return ok(undefined, "Marked paid; employees can see their payslips");
}

// Structures and adjustments ---------------------------------------------------------------------

export async function saveStructure(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const f = formObject(form);
  const v = z
    .object({
      companyId: uuid,
      employeeId: uuid,
      effectiveFrom: isoDate,
      pt_category: z.enum(["standard", "women", "exempt"]),
      monthly_tds: amount.or(z.literal("")),
      note: z.string().max(500).optional(),
    })
    .safeParse(f);
  if (!v.success) return fail(firstIssue(v.error));
  const lines = Object.entries(f)
    .filter(([k]) => k.startsWith("comp:"))
    .map(([k, val]) => ({ component_id: k.slice(5), monthly_amount: val.trim() || "0" }));
  for (const l of lines) {
    if (!uuid.safeParse(l.component_id).success || !amount.safeParse(l.monthly_amount).success) {
      return fail("Enter each amount as a number like 15000.");
    }
  }
  if (!lines.some((l) => money(l.monthly_amount).greaterThan(0))) return fail("Enter at least one amount.");
  try {
    const { supabase } = await requireCapability(v.data.companyId, "payroll.manage");
    const { error } = await supabase.rpc("save_salary_structure", {
      p_employee: v.data.employeeId,
      p_effective_from: v.data.effectiveFrom,
      p_lines: lines,
      p_pf_applicable: f.pf_applicable === "on",
      p_eps_eligible: f.eps_eligible === "on",
      p_esi_applicable: f.esi_applicable === "on",
      p_pf_full_wages: f.pf_full_wages === "on",
      p_pt_category: v.data.pt_category,
      p_monthly_tds: Number(v.data.monthly_tds || 0),
      p_note: v.data.note || undefined,
    });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath(`/payroll/salaries/${v.data.employeeId}`);
  return ok(undefined, `Salary from ${formatDate(v.data.effectiveFrom)} saved`);
}

export async function addAdjustment(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const v = z
    .object({
      companyId: uuid,
      employeeId: z.uuid({ message: "Choose a person" }),
      month: z.string().regex(/^\d{4}-\d{2}$/, "Choose a month"),
      label: z.string().trim().min(2, "Name it, e.g. Arrears or Advance recovery").max(80),
      side: z.enum(["earning", "deduction"]),
      amount,
      reason: z.string().trim().min(3, "Give a reason").max(500),
    })
    .safeParse(formObject(form));
  if (!v.success) return fail(firstIssue(v.error));
  try {
    const { supabase } = await requireCapability(v.data.companyId, "payroll.manage");
    const { error } = await supabase.rpc("add_payroll_adjustment", {
      p_employee: v.data.employeeId,
      p_month: `${v.data.month}-01`,
      p_label: v.data.label,
      p_side: v.data.side,
      p_amount: Number(v.data.amount),
      p_counts_as_wage: form.get("counts_as_wage") === "on",
      p_reason: v.data.reason,
    });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/payroll/adjustments");
  return ok(undefined, "Adjustment added");
}

export async function cancelAdjustment(companyId: string, id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "payroll.manage");
    const { error } = await supabase.rpc("cancel_payroll_adjustment", { p_adjustment: id });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/payroll/adjustments");
  return ok(undefined, "Adjustment cancelled");
}

// Settings, components, statutory rules ----------------------------------------------------------

export async function saveSettings(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const v = z
    .object({
      companyId: uuid,
      proration_basis: z.enum(["calendar_days", "working_days", "fixed_30"]),
      pf_code: z.string().trim().max(40).optional(),
      esi_code: z.string().trim().max(40).optional(),
    })
    .safeParse(formObject(form));
  if (!v.success) return fail(firstIssue(v.error));
  try {
    const { supabase } = await requireCapability(v.data.companyId, "payroll.manage");
    const { error } = await supabase
      .from("payroll_settings")
      .update({
        proration_basis: v.data.proration_basis,
        require_second_approver: form.get("require_second_approver") === "on",
        pf_on_full_wages: form.get("pf_on_full_wages") === "on",
        registrations: { pf_code: v.data.pf_code || null, esi_code: v.data.esi_code || null },
      })
      .eq("company_id", v.data.companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/payroll");
  return ok(undefined, "Payroll settings saved");
}

export async function saveComponent(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const v = z
    .object({
      companyId: uuid,
      id: uuid.optional().or(z.literal("")),
      name: z.string().trim().min(1, "Name it").max(60),
      code: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z][A-Z0-9_]{1,19}$/, "Code: capital letters, digits and _ (e.g. CONVEYANCE)"),
      type: z.enum(["earning", "deduction"]),
      sort: z.coerce.number().int().min(0).max(999).default(100),
    })
    .safeParse(formObject(form));
  if (!v.success) return fail(firstIssue(v.error));
  const flags = {
    counts_as_wage: form.get("counts_as_wage") === "on",
    prorated: form.get("prorated") === "on",
  };
  try {
    const { supabase } = await requireCapability(v.data.companyId, "payroll.manage");
    const { error } = v.data.id
      ? await supabase
          .from("salary_components")
          .update({ name: v.data.name, sort: v.data.sort, active: form.get("active") === "on", ...flags })
          .eq("id", v.data.id)
          .eq("company_id", v.data.companyId)
      : await supabase.from("salary_components").insert({
          company_id: v.data.companyId,
          name: v.data.name,
          code: v.data.code,
          type: v.data.type,
          sort: v.data.sort,
          ...flags,
        });
    if (error) return fail(error.code === "23505" ? "That code is in use." : friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/payroll");
  return ok(undefined, "Component saved");
}

/** A company override of a statutory rule (platform defaults are changed from the platform console). */
export async function saveRule(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const f = formObject(form);
  const v = z
    .object({
      companyId: uuid.optional().or(z.literal("")),
      type: z.enum(["wage_rule", "pf", "esi", "pt"]),
      state: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^([A-Z]{2})?$/, "State: two letters, e.g. MH"),
      effectiveFrom: isoDate,
      values: z.string().min(2),
    })
    .safeParse(f);
  if (!v.success) return fail(firstIssue(v.error));
  let values: unknown;
  try {
    values = RULE_SCHEMAS[v.data.type as RuleType].parse(JSON.parse(v.data.values));
  } catch {
    return fail("The values do not match this rule type. Start from the current values shown.");
  }
  if ((v.data.type === "pt") !== !!v.data.state)
    return fail("Professional tax needs a state; other rules must not have one.");
  try {
    const companyId = v.data.companyId || null;
    const { supabase } = companyId ? await requireCapability(companyId, "payroll.manage") : await signedInAal2();
    const { error } = await supabase.rpc("save_statutory_rule", {
      p_company: companyId as string,
      p_type: v.data.type,
      p_state: v.data.state,
      p_effective_from: v.data.effectiveFrom,
      p_values: values as Json,
    });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/payroll");
  revalidatePath("/platform/statutory");
  return ok(undefined, "Rule saved (unverified until an accountant confirms it)");
}

export async function verifyRule(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const v = z
    .object({
      ruleId: uuid,
      verifiedBy: z.string().trim().min(2, "Name the person who checked it").max(120),
      verifiedOn: isoDate,
      note: z.string().trim().max(500).optional(),
    })
    .safeParse(formObject(form));
  if (!v.success) return fail(firstIssue(v.error));
  try {
    // Platform rules: a platform admin; company rules: that company's admin. The database decides which applies.
    const { supabase } = await signedInAal2();
    const { error } = await supabase.rpc("verify_statutory_rule", {
      p_rule: v.data.ruleId,
      p_verified_by: v.data.verifiedBy,
      p_verified_on: v.data.verifiedOn,
      p_note: v.data.note || undefined,
    });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/payroll");
  revalidatePath("/platform/statutory");
  return ok(undefined, "Verification recorded");
}

// Exports (admin only, audited, every cell neutralised) ----------------------------------------------

type ExportKind = "bank" | "register" | "pf" | "esi";

export async function exportRun(
  companyId: string,
  runId: string,
  kind: ExportKind,
): Promise<ActionResult<{ csv: string; fileName: string }>> {
  try {
    const { supabase } = await requireCapability(companyId, "payroll.manage");
    const { data: run } = await supabase.from("payroll_runs").select("month, status").eq("id", runId).single();
    if (!run) return fail("Payroll not found.");
    const { data: items, error } = await supabase
      .from("payroll_items")
      .select(
        "id, employee_id, gross, wages, pf_wage, deductions, employer_cost, net, paid_days, lop_days, employees(code, membership_id), payroll_lines(code, label, side, amount)",
      )
      .eq("run_id", runId)
      .order("employee_id");
    if (error) return fail(friendlyError(error));
    const { data: people } = await supabase.rpc("company_directory", { p_company_id: companyId });
    const name = new Map((people ?? []).map((p) => [p.employee_id, p.full_name || p.email]));
    const sorted = [...(items ?? [])].sort((a, b) => (a.employees?.code ?? "").localeCompare(b.employees?.code ?? ""));
    const amt = (i: (typeof sorted)[number], code: string) => i.payroll_lines.find((l) => l.code === code)?.amount ?? 0;
    let rows: (string | number)[][] = [];

    if (kind === "bank") {
      if (!["approved", "paid", "locked"].includes(run.status))
        return fail("Approve the payroll before the bank file.");
      // Bank details are encrypted; the service role reads them only after the admin check above.
      const { data: priv } = await createAdminClient()
        .from("employee_private")
        .select("employee_id, bank_account, ifsc")
        .in(
          "employee_id",
          sorted.map((i) => i.employee_id),
        );
      const bank = new Map((priv ?? []).map((p) => [p.employee_id, p]));
      rows = [["Employee code", "Name", "Account number", "IFSC", "Amount"]];
      for (const i of sorted) {
        if (money(i.net).lessThanOrEqualTo(0)) continue;
        const b = bank.get(i.employee_id);
        rows.push([
          i.employees?.code ?? "",
          name.get(i.employee_id) ?? "",
          b?.bank_account ? decryptPii(b.bank_account) : "",
          b?.ifsc ?? "",
          money(i.net).toFixed(2),
        ]);
      }
    } else if (kind === "register") {
      const codes: { code: string; label: string }[] = [];
      for (const i of sorted) for (const l of i.payroll_lines) if (!codes.some((c) => c.code === l.code)) codes.push(l);
      rows = [
        [
          "Employee code",
          "Name",
          "Paid days",
          "LOP days",
          ...codes.map((c) => c.label),
          "Gross",
          "Deductions",
          "Net",
          "Employer cost",
        ],
      ];
      for (const i of sorted) {
        rows.push([
          i.employees?.code ?? "",
          name.get(i.employee_id) ?? "",
          i.paid_days,
          i.lop_days,
          ...codes.map((c) => amt(i, c.code)),
          i.gross,
          i.deductions,
          i.net,
          i.employer_cost,
        ]);
      }
    } else if (kind === "pf") {
      rows = [
        ["Employee code", "Name", "Wages", "PF wage", "Employee PF", "EPS", "EPF (employer)", "EDLI", "Admin charges"],
      ];
      for (const i of sorted) {
        if (!i.payroll_lines.some((l) => l.code === "PF_EE")) continue;
        rows.push([
          i.employees?.code ?? "",
          name.get(i.employee_id) ?? "",
          i.wages,
          i.pf_wage,
          amt(i, "PF_EE"),
          amt(i, "EPS"),
          amt(i, "EPF_ER"),
          amt(i, "EDLI"),
          amt(i, "PF_ADMIN"),
        ]);
      }
    } else {
      rows = [["Employee code", "Name", "ESI wages", "Employee ESI", "Employer ESI"]];
      for (const i of sorted) {
        if (!i.payroll_lines.some((l) => l.code === "ESI_EE")) continue;
        rows.push([
          i.employees?.code ?? "",
          name.get(i.employee_id) ?? "",
          i.wages,
          amt(i, "ESI_EE"),
          amt(i, "ESI_ER"),
        ]);
      }
    }
    await audit({
      companyId,
      action: `payroll.export_${kind}`,
      entity: "payroll_runs",
      entityId: runId,
      details: { rows: rows.length - 1 },
    });
    return ok({ csv: toCsv(rows), fileName: `payroll-${run.month.slice(0, 7)}-${kind}.csv` });
  } catch (error) {
    return fail(friendlyError(error));
  }
}
