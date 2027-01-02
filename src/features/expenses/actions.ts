"use server";

import { createHash } from "node:crypto";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requireCapability } from "@/lib/auth/require";
import { toCsv } from "@/lib/csv";
import { checkFile, signedUrl, uploadFile } from "@/lib/storage";

import { firstIssue } from "../auth/schemas";
import {
  gstinsByState,
  limitSchema,
  lineJson,
  lineSchema,
  settingsSchema,
  travelSchema,
  type LineInput,
} from "./schemas";

const id = z.uuid();
const month = z.string().regex(/^\d{4}-\d{2}$/, "Choose a month");

function refresh() {
  revalidatePath("/expenses", "layout");
  revalidatePath("/expense-claims");
  revalidatePath("/approvals");
}

// ---------------------------------------------------------------------------------------------------------
// Trips
// ---------------------------------------------------------------------------------------------------------

export async function requestTravel(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const companyId = String(form.get("companyId") ?? "");
  const read = (k: string) => String(form.get(k) ?? "");
  const parsed = travelSchema.safeParse({
    purpose: read("purpose"),
    fromCity: read("fromCity"),
    toCity: read("toCity"),
    departOn: read("departOn"),
    returnOn: read("returnOn"),
    mode: read("mode"),
    estimatedCost: read("estimatedCost"),
    advanceRequested: read("advanceRequested"),
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(companyId, "expenses.self");
    const { error } = await supabase.rpc("request_travel", {
      p_company_id: companyId,
      p_purpose: v.purpose,
      p_from_city: v.fromCity,
      p_to_city: v.toCity,
      p_depart_on: v.departOn,
      p_return_on: v.returnOn,
      p_mode: v.mode,
      p_estimated_cost: v.estimatedCost ? Number(v.estimatedCost) : undefined,
      p_advance_requested: v.advanceRequested ? Number(v.advanceRequested) : undefined,
    });
    if (error) throw error;
    refresh();
    return ok(undefined, "Trip request sent");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function cancelTravel(companyId: string, requestId: string): Promise<ActionResult> {
  if (!id.safeParse(requestId).success) return fail("Trip not found");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.self");
    const { error } = await supabase.rpc("cancel_travel_request", { p_request_id: requestId });
    if (error) throw error;
    refresh();
    return ok(undefined, "Trip cancelled");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function decideTravel(
  companyId: string,
  requestId: string,
  approve: boolean,
  note?: string,
): Promise<ActionResult> {
  if (!id.safeParse(requestId).success) return fail("Trip not found");
  try {
    const { supabase } = await requireCapability(companyId, "approvals.view");
    const { error } = await supabase.rpc("decide_travel_request", {
      p_request_id: requestId,
      p_approve: approve,
      p_note: note?.trim() || undefined,
    });
    if (error) throw error;
    refresh();
    return ok(undefined, approve ? "Trip approved" : "Trip rejected");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function issueAdvance(
  companyId: string,
  input: { requestId: string; amount: string; issuedOn: string; reference?: string },
): Promise<ActionResult> {
  const parsed = z
    .object({
      requestId: z.uuid(),
      amount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter the amount"),
      issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date"),
      reference: z.string().max(60).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "expenses.manage");
    const { error } = await supabase.rpc("issue_travel_advance", {
      p_request_id: parsed.data.requestId,
      p_amount: Number(parsed.data.amount),
      p_issued_on: parsed.data.issuedOn,
      p_reference: parsed.data.reference?.trim() || undefined,
    });
    if (error) throw error;
    refresh();
    return ok(undefined, "Advance recorded");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

// ---------------------------------------------------------------------------------------------------------
// Claims (the employee)
// ---------------------------------------------------------------------------------------------------------

export async function saveClaim(
  companyId: string,
  claimId: string | null,
  input: { title: string; travelRequestId?: string },
): Promise<ActionResult<{ id: string }>> {
  const parsed = z
    .object({
      title: z.string().trim().min(3, "Give the claim a title").max(120),
      travelRequestId: z.uuid().optional().or(z.literal("")),
    })
    .safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (claimId && !id.safeParse(claimId).success) return fail("Claim not found");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.self");
    const { data, error } = await supabase.rpc("save_expense_claim", {
      p_company_id: companyId,
      p_claim_id: claimId as string,
      p_title: parsed.data.title,
      p_travel_request_id: parsed.data.travelRequestId || undefined,
    });
    if (error) throw error;
    refresh();
    return ok({ id: data as string }, claimId ? "Saved" : "Claim started: add your expenses");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function saveLine(
  companyId: string,
  claimId: string,
  lineId: string | null,
  input: LineInput,
): Promise<ActionResult> {
  const parsed = lineSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (!id.safeParse(claimId).success || (lineId && !id.safeParse(lineId).success)) return fail("Claim not found");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.self");
    const { error } = await supabase.rpc("save_expense_line", {
      p_claim_id: claimId,
      p_line_id: lineId as string,
      p_line: lineJson(parsed.data),
    });
    if (error) throw error;
    refresh();
    return ok(undefined, "Expense saved");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function removeLine(companyId: string, lineId: string): Promise<ActionResult> {
  if (!id.safeParse(lineId).success) return fail("Line not found");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.self");
    const { error } = await supabase.rpc("remove_expense_line", { p_line_id: lineId });
    if (error) throw error;
    refresh();
    return ok(undefined, "Removed");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

/** Receipt upload: the claim must be the caller's draft; a file already claimed in the company is refused first. */
export async function uploadReceipt(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const companyId = String(form.get("companyId") ?? "");
  const lineId = String(form.get("lineId") ?? "");
  const file = form.get("file");
  if (!id.safeParse(lineId).success) return fail("Line not found");
  if (!(file instanceof File)) return fail("Choose a file");
  const problem = checkFile("receipts", file);
  if (problem) return fail(problem);
  try {
    const { supabase } = await requireCapability(companyId, "expenses.self");
    const { data: line } = await supabase
      .from("expense_lines")
      .select("id, expense_claims(employee_id, status)")
      .eq("id", lineId)
      .maybeSingle();
    const claim = line?.expense_claims;
    if (!line || !claim || claim.status !== "draft") return fail("Only a draft claim's expenses can take a receipt");
    const hash = createHash("sha256")
      .update(Buffer.from(await file.arrayBuffer()))
      .digest("hex");
    const { data: taken } = await supabase.rpc("expense_receipt_claimed", { p_company_id: companyId, p_hash: hash });
    if (taken) return fail("This receipt has already been claimed");
    const path = await uploadFile("receipts", companyId, claim.employee_id, file);
    const { error } = await supabase.rpc("attach_expense_receipt", {
      p_line_id: lineId,
      p_path: path,
      p_hash: hash,
      p_type: file.type,
    });
    if (error) throw error;
    refresh();
    return ok(undefined, "Receipt attached");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

/** Access is decided by reading the line as the user (row-level security) before a link is signed. */
export async function receiptLink(companyId: string, lineId: string): Promise<ActionResult<{ url: string }>> {
  if (!id.safeParse(lineId).success) return fail("Receipt not found");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.self");
    const { data } = await supabase.from("expense_lines").select("receipt_path").eq("id", lineId).maybeSingle();
    if (!data?.receipt_path) return fail("Receipt not found");
    const url = await signedUrl("receipts", data.receipt_path, 60);
    return url ? ok({ url }) : fail("Receipt not found");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function submitClaim(companyId: string, claimId: string): Promise<ActionResult> {
  if (!id.safeParse(claimId).success) return fail("Claim not found");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.self");
    const { error } = await supabase.rpc("submit_expense_claim", { p_claim_id: claimId });
    if (error) throw error;
    refresh();
    return ok(undefined, "Submitted for approval");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function cancelClaim(companyId: string, claimId: string): Promise<ActionResult> {
  if (!id.safeParse(claimId).success) return fail("Claim not found");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.self");
    const { error } = await supabase.rpc("cancel_expense_claim", { p_claim_id: claimId });
    if (error) throw error;
    refresh();
    return ok(undefined, "Claim cancelled");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

// ---------------------------------------------------------------------------------------------------------
// Approver and admin
// ---------------------------------------------------------------------------------------------------------

export async function decideClaim(
  companyId: string,
  claimId: string,
  approve: boolean,
  note?: string,
  lines: { id: string; approvedAmount: string }[] = [],
): Promise<ActionResult> {
  if (!id.safeParse(claimId).success) return fail("Claim not found");
  const parsed = z
    .array(z.object({ id: z.uuid(), approvedAmount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter an amount") }))
    .max(500)
    .safeParse(lines);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "approvals.view");
    const { error } = await supabase.rpc("decide_expense_claim", {
      p_claim_id: claimId,
      p_approve: approve,
      p_lines: parsed.data.map((l) => ({ id: l.id, approved_amount: Number(l.approvedAmount) })),
      p_note: note?.trim() || undefined,
    });
    if (error) throw error;
    refresh();
    return ok(undefined, approve ? "Claim approved" : "Claim rejected");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function financeCheck(companyId: string, claimId: string, note?: string): Promise<ActionResult> {
  if (!id.safeParse(claimId).success) return fail("Claim not found");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.manage");
    const { error } = await supabase.rpc("finance_check_claim", {
      p_claim_id: claimId,
      p_note: note?.trim() || undefined,
    });
    if (error) throw error;
    refresh();
    return ok(undefined, "Checked");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function reimburseClaim(
  companyId: string,
  input: { claimId: string; via: "payroll" | "bank"; month?: string; reference?: string },
): Promise<ActionResult<{ net: number }>> {
  const parsed = z
    .object({
      claimId: z.uuid(),
      via: z.enum(["payroll", "bank"]),
      month: month.optional().or(z.literal("")),
      reference: z.string().max(60).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "expenses.manage");
    const { data, error } = await supabase.rpc("reimburse_expense_claim", {
      p_claim_id: parsed.data.claimId,
      p_via: parsed.data.via,
      p_month: parsed.data.month ? `${parsed.data.month}-01` : undefined,
      p_reference: parsed.data.reference?.trim() || undefined,
    });
    if (error) throw error;
    refresh();
    const net = Number(data);
    return ok(
      { net },
      net < 0
        ? "The advance was more than the claim: the difference is recovered"
        : parsed.data.via === "payroll"
          ? "Added to payroll as a reimbursement"
          : "Marked as paid",
    );
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function reopenWindow(companyId: string, claimId: string, reason: string): Promise<ActionResult> {
  if (!id.safeParse(claimId).success) return fail("Claim not found");
  if (reason.trim().length < 3) return fail("Give a reason");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.manage");
    const { error } = await supabase.rpc("reopen_claim_window", { p_claim_id: claimId, p_reason: reason.trim() });
    if (error) throw error;
    refresh();
    return ok(undefined, "Older expenses can now be added to this claim");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

// ---------------------------------------------------------------------------------------------------------
// Policy
// ---------------------------------------------------------------------------------------------------------

export async function saveExpenseSettings(
  companyId: string,
  input: z.input<typeof settingsSchema>,
): Promise<ActionResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(companyId, "expenses.manage");
    const { error } = await supabase
      .from("expense_settings")
      .update({
        claim_window_days: v.claimWindowDays,
        receipt_required_above: Number(v.receiptRequiredAbove),
        require_finance_check: v.requireFinanceCheck,
        trip_approval_required: v.tripApprovalRequired,
        mileage_rates: v.mileage,
        company_gstins: gstinsByState(v.gstins),
      })
      .eq("company_id", companyId);
    if (error) throw error;
    refresh();
    return ok(undefined, "Policy saved");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function saveExpenseCategory(
  companyId: string,
  categoryId: string,
  input: {
    requiresReceipt: boolean;
    travel: boolean;
    taxable: boolean;
    itcEligible: boolean;
    active: boolean;
    reviewed: boolean;
  },
): Promise<ActionResult> {
  if (!id.safeParse(categoryId).success) return fail("Category not found");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.manage");
    const { error } = await supabase
      .from("expense_categories")
      .update({
        requires_receipt: !!input.requiresReceipt,
        travel: !!input.travel,
        taxable: !!input.taxable,
        itc_eligible: !!input.itcEligible,
        active: !!input.active,
        ...(input.reviewed ? { tax_reviewed_on: new Date().toISOString().slice(0, 10) } : {}),
      })
      .eq("id", categoryId)
      .eq("company_id", companyId);
    if (error) throw error;
    refresh();
    return ok(undefined, "Category saved");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function saveLimit(companyId: string, input: z.input<typeof limitSchema>): Promise<ActionResult> {
  const parsed = limitSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(companyId, "expenses.manage");
    const { error } = await supabase.from("expense_limits").insert({
      company_id: companyId,
      category_id: v.categoryId,
      grade: v.grade || null,
      city_tier: v.cityTier ? Number(v.cityTier) : null,
      amount: Number(v.amount),
      per: v.per,
    });
    if (error) {
      if (error.code === "23505") return fail("A limit for that category, grade and tier exists: remove it first");
      throw error;
    }
    refresh();
    return ok(undefined, "Limit added");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function removeLimit(companyId: string, limitId: string): Promise<ActionResult> {
  if (!id.safeParse(limitId).success) return fail("Limit not found");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.manage");
    const { error } = await supabase.from("expense_limits").delete().eq("id", limitId).eq("company_id", companyId);
    if (error) throw error;
    refresh();
    return ok(undefined, "Limit removed");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function saveCityTier(
  companyId: string,
  input: { city: string; state?: string; tier: string },
): Promise<ActionResult> {
  const parsed = z
    .object({
      city: z.string().trim().min(2, "Enter the city").max(60),
      state: z.string().trim().max(40).optional(),
      tier: z.enum(["1", "2", "3"]),
    })
    .safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "expenses.manage");
    const { data: existing } = await supabase
      .from("city_tiers")
      .select("id")
      .eq("company_id", companyId)
      .ilike("city", parsed.data.city.replace(/[%_\\]/g, ""))
      .maybeSingle();
    const row = { city: parsed.data.city, state: parsed.data.state || null, tier: Number(parsed.data.tier) };
    const { error } = existing
      ? await supabase.from("city_tiers").update(row).eq("id", existing.id)
      : await supabase.from("city_tiers").insert({ ...row, company_id: companyId });
    if (error) throw error;
    refresh();
    return ok(undefined, `${parsed.data.city} is tier ${parsed.data.tier}`);
  } catch (error) {
    return fail(friendlyError(error));
  }
}

// ---------------------------------------------------------------------------------------------------------
// Registers (admins; every cell neutralised; audited)
// ---------------------------------------------------------------------------------------------------------

export async function exportExpenses(
  companyId: string,
  kind: "claims" | "gst",
  from: string,
  to: string,
): Promise<ActionResult<{ csv: string; fileName: string }>> {
  const range = z.object({ from: z.iso.date(), to: z.iso.date() }).safeParse({ from, to });
  if (!range.success || from > to) return fail("Choose a valid date range");
  try {
    const { supabase } = await requireCapability(companyId, "expenses.manage");
    const [{ data: lines, error }, { data: people }] = await Promise.all([
      supabase
        .from("expense_lines")
        .select(
          "spent_on, description, city, city_tier, units, km, vehicle, amount, approved_amount, over_limit, justification, vendor_name, vendor_gstin, invoice_no, gst_amount, company_gstin_on_bill, receipt_hash, expense_categories(code, name, taxable, itc_eligible), expense_claims!inner(title, status, employee_id, reimbursed_via, reimbursed_on)",
        )
        .eq("company_id", companyId)
        .gte("spent_on", from)
        .lte("spent_on", to)
        .order("spent_on")
        .limit(20000),
      supabase.rpc("company_directory", { p_company_id: companyId }),
    ]);
    if (error) throw error;
    const who = new Map((people ?? []).map((p) => [p.employee_id, p]));
    const rows = (lines ?? []).filter((l) =>
      kind === "gst" ? l.company_gstin_on_bill && l.vendor_gstin : l.expense_claims.status !== "draft",
    );
    const header =
      kind === "gst"
        ? [
            "date",
            "employee_code",
            "employee",
            "category",
            "vendor",
            "vendor_gstin",
            "invoice_no",
            "amount",
            "gst_amount",
            "itc_eligible_category",
            "claim_status",
          ]
        : [
            "date",
            "employee_code",
            "employee",
            "claim",
            "claim_status",
            "category",
            "description",
            "city",
            "tier",
            "units",
            "km",
            "vehicle",
            "amount",
            "approved_amount",
            "over_limit",
            "justification",
            "vendor",
            "vendor_gstin",
            "invoice_no",
            "gst_amount",
            "company_gstin_on_bill",
            "receipt",
            "taxable_category",
            "reimbursed_via",
            "reimbursed_on",
          ];
    const body = rows.map((l) => {
      const p = who.get(l.expense_claims.employee_id);
      const c = l.expense_categories;
      return kind === "gst"
        ? [
            l.spent_on,
            p?.code,
            p?.full_name,
            c?.name,
            l.vendor_name,
            l.vendor_gstin,
            l.invoice_no,
            l.amount,
            l.gst_amount,
            c?.itc_eligible ? "yes" : "no",
            l.expense_claims.status,
          ]
        : [
            l.spent_on,
            p?.code,
            p?.full_name,
            l.expense_claims.title,
            l.expense_claims.status,
            c?.name,
            l.description,
            l.city,
            l.city_tier,
            l.units,
            l.km,
            l.vehicle,
            l.amount,
            l.approved_amount,
            l.over_limit ? "yes" : "no",
            l.justification,
            l.vendor_name,
            l.vendor_gstin,
            l.invoice_no,
            l.gst_amount,
            l.company_gstin_on_bill ? "yes" : "no",
            l.receipt_hash ? "yes" : "no",
            c?.taxable ? "yes" : "no",
            l.expense_claims.reimbursed_via,
            l.expense_claims.reimbursed_on,
          ];
    });
    await audit({
      companyId,
      action: "expenses.exported",
      entity: "expense_lines",
      details: { kind, from, to, rows: body.length },
    });
    return ok({ csv: toCsv([header, ...body]), fileName: `expenses-${kind}-${from}-to-${to}.csv` });
  } catch (error) {
    return fail(friendlyError(error));
  }
}
