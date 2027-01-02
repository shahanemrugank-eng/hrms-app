"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { errorHint, fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requireCapability } from "@/lib/auth/require";
import { toCsv } from "@/lib/csv";
import type { Json } from "@/lib/database.types";
import { removeFiles } from "@/lib/storage";

import { firstIssue } from "../auth/schemas";
import { BuildError } from "../payroll/build";

import { computeFnf, type FnfInputs } from "./build";
import {
  acceptSchema,
  amountSchema,
  EPF_REASONS,
  interviewSchema,
  itemSchema,
  recordSchema,
  resignationSchema,
  settingsSchema,
  templateItemSchema,
} from "./schemas";

const id = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function refresh(separationId?: string) {
  revalidatePath("/exit");
  revalidatePath("/exits");
  revalidatePath("/approvals");
  if (separationId) revalidatePath(`/exits/${separationId}`);
}

/** Check the capability, run one database function, refresh the exit pages. */
async function guardedRpc(
  companyId: string,
  capability: "exit.self" | "exit.manage" | "approvals.view",
  fn: (supabase: Awaited<ReturnType<typeof requireCapability>>["supabase"]) => PromiseLike<{ error: unknown }>,
  message: string,
  separationId?: string,
): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, capability);
    const { error } = await fn(supabase);
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh(separationId);
  return ok(undefined, message);
}

// ---------------------------------------------------------------------------------------------------------
// Resignation and separation
// ---------------------------------------------------------------------------------------------------------

export async function submitResignation(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const companyId = String(form.get("companyId") ?? "");
  const parsed = resignationSchema.safeParse({
    lastDay: String(form.get("lastDay") ?? ""),
    reason: String(form.get("reason") ?? ""),
    reasonText: String(form.get("reasonText") ?? ""),
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  return guardedRpc(
    companyId,
    "exit.self",
    (s) =>
      s.rpc("submit_resignation", {
        p_company: companyId,
        p_last_day: v.lastDay,
        p_reason_category: v.reason,
        p_reason_text: v.reasonText,
      }),
    "Resignation sent to your manager",
  );
}

export async function withdrawResignation(companyId: string, separationId: string): Promise<ActionResult> {
  if (!id.safeParse(separationId).success) return fail("Not found.");
  return guardedRpc(
    companyId,
    "exit.self",
    (s) => s.rpc("withdraw_separation", { p_separation: separationId }),
    "Resignation withdrawn",
    separationId,
  );
}

export async function recordSeparation(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const companyId = String(form.get("companyId") ?? "");
  const read = (k: string) => String(form.get(k) ?? "");
  const parsed = recordSchema.safeParse({
    employeeId: read("employeeId"),
    type: read("type"),
    submittedOn: read("submittedOn"),
    lastDay: read("lastDay"),
    reason: read("reason"),
    reasonText: read("reasonText"),
    noticeDays: read("noticeDays"),
    shortfallAction: read("shortfallAction"),
    shortfallNote: read("shortfallNote"),
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  let newId: string | null = null;
  try {
    const { supabase } = await requireCapability(companyId, "exit.manage");
    const { data, error } = await supabase.rpc("record_separation", {
      p_employee: v.employeeId,
      p_type: v.type,
      p_submitted_on: v.submittedOn,
      p_last_day: v.lastDay,
      p_reason_category: v.reason,
      p_reason_text: v.reasonText,
      p_notice_days: v.noticeDays,
      p_shortfall_action: v.shortfallAction,
      p_shortfall_note: v.shortfallNote,
    });
    if (error) return fail(friendlyError(error), errorHint(error));
    newId = data;
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh();
  return ok(newId ? { id: newId } : undefined, "Exit recorded") as ActionResult;
}

export async function acceptSeparation(
  companyId: string,
  separationId: string,
  input: z.input<typeof acceptSchema>,
): Promise<ActionResult> {
  if (!id.safeParse(separationId).success) return fail("Not found.");
  const parsed = acceptSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  return guardedRpc(
    companyId,
    "approvals.view",
    (s) =>
      s.rpc("accept_separation", {
        p_separation: separationId,
        p_last_day: v.lastDay,
        p_shortfall_action: v.shortfallAction,
        p_note: v.note,
        p_replacement_manager: v.replacementManager,
      }),
    "Resignation accepted",
    separationId,
  );
}

export async function changeLastDay(
  companyId: string,
  separationId: string,
  lastDay: string,
  reason: string,
): Promise<ActionResult> {
  if (!id.safeParse(separationId).success || !isoDate.safeParse(lastDay).success) return fail("Choose a date.");
  if (reason.trim().length < 3) return fail("Say why the last day changes.");
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) => s.rpc("change_last_day", { p_separation: separationId, p_last_day: lastDay, p_reason: reason.trim() }),
    "Last day changed",
    separationId,
  );
}

export async function cancelSeparation(companyId: string, separationId: string, reason: string): Promise<ActionResult> {
  if (!id.safeParse(separationId).success) return fail("Not found.");
  if (reason.trim().length < 3) return fail("Say why the exit is cancelled.");
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) => s.rpc("cancel_separation", { p_separation: separationId, p_reason: reason.trim() }),
    "Exit cancelled",
    separationId,
  );
}

// ---------------------------------------------------------------------------------------------------------
// Checklist and interview
// ---------------------------------------------------------------------------------------------------------

export async function updateExitTask(
  companyId: string,
  taskId: string,
  status: "pending" | "done" | "not_applicable",
  note?: string,
): Promise<ActionResult> {
  if (!id.safeParse(taskId).success) return fail("Not found.");
  if (!["pending", "done", "not_applicable"].includes(status)) return fail("Unknown status.");
  return guardedRpc(
    companyId,
    "exit.self",
    (s) => s.rpc("update_exit_task", { p_task: taskId, p_status: status, p_note: note?.trim() || undefined }),
    "Task updated",
  );
}

export async function refreshExitTasks(companyId: string, separationId: string): Promise<ActionResult> {
  if (!id.safeParse(separationId).success) return fail("Not found.");
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) => s.rpc("refresh_exit_tasks", { p_separation: separationId }),
    "Checklist refreshed",
    separationId,
  );
}

export async function saveExitInterview(
  companyId: string,
  separationId: string,
  input: z.input<typeof interviewSchema>,
): Promise<ActionResult> {
  if (!id.safeParse(separationId).success) return fail("Not found.");
  const parsed = interviewSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { conductedOn, ...answers } = parsed.data;
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) =>
      s.rpc("save_exit_interview", {
        p_separation: separationId,
        p_answers: answers as Json,
        p_conducted_on: conductedOn,
      }),
    "Exit interview saved",
    separationId,
  );
}

export async function completeClearance(companyId: string, separationId: string): Promise<ActionResult> {
  if (!id.safeParse(separationId).success) return fail("Not found.");
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) => s.rpc("complete_clearance", { p_separation: separationId }),
    "Clearance complete",
    separationId,
  );
}

// ---------------------------------------------------------------------------------------------------------
// Full and final settlement
// ---------------------------------------------------------------------------------------------------------

/** Gather inputs in the database, calculate here, and store the result against the inputs' hash. */
export async function computeSettlement(
  companyId: string,
  statementId: string,
  separationId: string,
): Promise<ActionResult> {
  if (!id.safeParse(statementId).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "exit.manage");
    const { data, error } = await supabase.rpc("fnf_compute_inputs", { p_statement: statementId });
    if (error) return fail(friendlyError(error), errorHint(error));
    const { hash, inputs } = data as unknown as { hash: string; inputs: FnfInputs };
    let computed;
    try {
      computed = computeFnf(inputs);
    } catch (e) {
      if (e instanceof BuildError) return fail(e.message);
      throw e;
    }
    const { error: saveError } = await supabase.rpc("save_fnf_compute", {
      p_statement: statementId,
      p_hash: hash,
      p_lines: computed.saved.lines as unknown as Json,
      p_totals: computed.saved.totals as unknown as Json,
      p_snapshot: computed.saved.snapshot as unknown as Json,
    });
    if (saveError) return fail(friendlyError(saveError), errorHint(saveError));
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh(separationId);
  return ok(undefined, "Settlement calculated");
}

export async function addFnfItem(
  companyId: string,
  statementId: string,
  separationId: string,
  input: z.input<typeof itemSchema>,
): Promise<ActionResult> {
  if (!id.safeParse(statementId).success) return fail("Not found.");
  const parsed = itemSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) =>
      s.rpc("add_fnf_item", {
        p_statement: statementId,
        p_label: v.label,
        p_side: v.side,
        p_amount: Number(v.amount),
        p_reason: v.reason,
      }),
    "Item added: calculate again",
    separationId,
  );
}

export async function cancelFnfItem(companyId: string, itemId: string, separationId: string): Promise<ActionResult> {
  if (!id.safeParse(itemId).success) return fail("Not found.");
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) => s.rpc("cancel_fnf_item", { p_item: itemId }),
    "Item removed: calculate again",
    separationId,
  );
}

export async function setFnfTds(
  companyId: string,
  statementId: string,
  separationId: string,
  tds: string,
): Promise<ActionResult> {
  if (!id.safeParse(statementId).success) return fail("Not found.");
  const parsed = amountSchema.safeParse(tds || "0");
  if (!parsed.success) return fail(firstIssue(parsed.error));
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) => s.rpc("set_fnf_tds", { p_statement: statementId, p_tds: Number(parsed.data) }),
    "TDS saved: calculate again",
    separationId,
  );
}

export async function reviewFnf(companyId: string, statementId: string, separationId: string): Promise<ActionResult> {
  if (!id.safeParse(statementId).success) return fail("Not found.");
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) => s.rpc("review_fnf", { p_statement: statementId }),
    "Marked as reviewed",
    separationId,
  );
}

export async function approveFnf(companyId: string, statementId: string, separationId: string): Promise<ActionResult> {
  if (!id.safeParse(statementId).success) return fail("Not found.");
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) => s.rpc("approve_fnf", { p_statement: statementId }),
    "Settlement approved",
    separationId,
  );
}

export async function markFnfPaid(
  companyId: string,
  statementId: string,
  separationId: string,
  part: "wages" | "all",
  paidOn: string,
  reference: string,
): Promise<ActionResult> {
  if (!id.safeParse(statementId).success) return fail("Not found.");
  if (!isoDate.safeParse(paidOn).success) return fail("Choose the payment date.");
  if (reference.trim().length < 3 || reference.trim().length > 60) return fail("Enter the bank reference (UTR).");
  if (part !== "wages" && part !== "all") return fail("Unknown payment.");
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) =>
      s.rpc("mark_fnf_paid", {
        p_statement: statementId,
        p_part: part,
        p_paid_on: paidOn,
        p_reference: reference.trim(),
      }),
    part === "wages" ? "Wages marked as paid" : "Settlement marked as paid",
    separationId,
  );
}

export async function closeSeparation(
  companyId: string,
  separationId: string,
  rehireEligible: boolean,
  epfReason: string,
): Promise<ActionResult> {
  if (!id.safeParse(separationId).success) return fail("Not found.");
  if (!(EPF_REASONS as readonly string[]).includes(epfReason)) return fail("Choose the EPF exit reason.");
  return guardedRpc(
    companyId,
    "exit.manage",
    (s) =>
      s.rpc("close_separation", {
        p_separation: separationId,
        p_rehire_eligible: rehireEligible,
        p_epf_exit_reason: epfReason,
      }),
    "Exit closed",
    separationId,
  );
}

// ---------------------------------------------------------------------------------------------------------
// Retention and erasure
// ---------------------------------------------------------------------------------------------------------

export async function eraseOptionalData(companyId: string, employeeId: string): Promise<ActionResult> {
  if (!id.safeParse(employeeId).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "exit.manage");
    const { data, error } = await supabase.rpc("erase_optional_data", { p_employee: employeeId });
    if (error) return fail(friendlyError(error), errorHint(error));
    const paths = ((data as { paths?: string[] } | null)?.paths ?? []).filter((p) => typeof p === "string");
    // The rows are archived in the database first; then the files go. A path lives in one of the two buckets.
    await removeFiles("documents", paths);
    await removeFiles("photos", paths);
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/exits/retention");
  return ok(undefined, "Optional personal data erased");
}

// ---------------------------------------------------------------------------------------------------------
// Export: leavers for the EPFO exit update (date of exit and reason)
// ---------------------------------------------------------------------------------------------------------

export async function exportExits(companyId: string, from: string, to: string): Promise<ActionResult<{ csv: string }>> {
  if (!isoDate.safeParse(from).success || !isoDate.safeParse(to).success || from > to) return fail("Choose the dates.");
  try {
    const { supabase } = await requireCapability(companyId, "exit.manage");
    const { data, error } = await supabase
      .from("separations")
      .select(
        "type, approved_last_day, epf_exit_reason, status, employees!separations_employee_id_company_id_fkey!inner(id, code, employee_private(uan))",
      )
      .eq("company_id", companyId)
      .in("status", ["accepted", "closed"])
      .gte("approved_last_day", from)
      .lte("approved_last_day", to)
      .order("approved_last_day");
    if (error) return fail(friendlyError(error));
    const ids = (data ?? []).map((r) => r.employees.id);
    const { data: names } = await supabase.rpc("company_directory", { p_company_id: companyId });
    const nameOf = new Map(
      (names ?? []).filter((n) => ids.includes(n.employee_id)).map((n) => [n.employee_id, n.full_name]),
    );
    const rows = (data ?? []).map((r) => {
      const priv = Array.isArray(r.employees.employee_private)
        ? r.employees.employee_private[0]
        : r.employees.employee_private;
      return [
        r.employees.code,
        nameOf.get(r.employees.id) ?? "",
        priv?.uan ?? "",
        r.approved_last_day,
        r.epf_exit_reason ?? "",
        r.type,
        r.status,
      ];
    });
    await audit({
      companyId,
      action: "exit.exported",
      entity: "separations",
      details: { from, to, rows: rows.length },
    });
    return ok({
      csv: toCsv([["Employee code", "Name", "UAN", "Date of exit", "EPF exit reason", "Type", "Status"], ...rows]),
    });
  } catch (error) {
    return fail(friendlyError(error));
  }
}

// ---------------------------------------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------------------------------------

export async function saveExitSettings(
  companyId: string,
  input: z.input<typeof settingsSchema>,
): Promise<ActionResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(companyId, "exit.manage");
    const { error } = await supabase
      .from("exit_settings")
      .update({
        default_notice_days: v.defaultNoticeDays,
        shortfall_basis: v.shortfallBasis,
        encashment_divisor: v.encashmentDivisor,
        gratuity_round_half_year: v.gratuityRoundHalfYear,
        withhold_relieving_letter: v.withholdRelievingLetter,
        retention_years: v.retentionYears,
        optional_erase_after_months: v.optionalEraseAfterMonths,
      })
      .eq("company_id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/exit");
  return ok(undefined, "Exit settings saved");
}

export async function saveExitTemplateItem(
  companyId: string,
  itemId: string | null,
  input: z.input<typeof templateItemSchema>,
): Promise<ActionResult> {
  if (itemId && !id.safeParse(itemId).success) return fail("Not found.");
  const parsed = templateItemSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  const row = {
    title: v.title,
    owner: v.owner,
    required: v.required,
    due_offset_days: v.dueOffsetDays,
    sort: v.sort,
    active: v.active,
  };
  try {
    const { supabase } = await requireCapability(companyId, "exit.manage");
    const { error } = itemId
      ? await supabase.from("exit_template_items").update(row).eq("id", itemId).eq("company_id", companyId)
      : await supabase.from("exit_template_items").insert({ ...row, company_id: companyId });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/exit");
  return ok(undefined, "Checklist saved");
}

export async function setLeaveEncashable(companyId: string, leaveTypeId: string, on: boolean): Promise<ActionResult> {
  if (!id.safeParse(leaveTypeId).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "exit.manage");
    const { error } = await supabase
      .from("leave_types")
      .update({ encash_on_exit: on })
      .eq("id", leaveTypeId)
      .eq("company_id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/exit");
  return ok(undefined, on ? "Encashed on exit" : "Not encashed on exit");
}
