"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requireCapability } from "@/lib/auth/require";
import { csvToObjects, neutralise, toCsv } from "@/lib/csv";

import { firstIssue } from "../auth/schemas";
import {
  assetSchema,
  categorySchema,
  CONDITIONS,
  EVENT_KINDS,
  IMPORT_COLUMNS,
  recoverySchema,
  RETIRED_REASONS,
  validateImportRows,
  type ImportRowError,
} from "./schemas";

const id = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function refresh() {
  revalidatePath("/assets", "layout");
}

// ---------------------------------------------------------------------------------------------------------
// Everyone: their own assets and requests
// ---------------------------------------------------------------------------------------------------------

export async function acknowledgeAsset(companyId: string, assignmentId: string): Promise<ActionResult> {
  if (!id.safeParse(assignmentId).success) return fail("Assignment not found");
  try {
    const { supabase } = await requireCapability(companyId, "assets.self");
    const { error } = await supabase.rpc("acknowledge_asset", { p_assignment_id: assignmentId });
    if (error) throw error;
    refresh();
    return ok(undefined, "Thanks, receipt confirmed");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function requestAsset(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const input = z
    .object({
      companyId: z.uuid(),
      categoryId: z.uuid("Choose what you need"),
      reason: z.string().trim().min(3, "Say why you need it").max(500),
    })
    .safeParse({ companyId: form.get("companyId"), categoryId: form.get("categoryId"), reason: form.get("reason") });
  if (!input.success) return fail(firstIssue(input.error));
  try {
    const { supabase } = await requireCapability(input.data.companyId, "assets.self");
    const { error } = await supabase.rpc("request_asset", {
      p_company_id: input.data.companyId,
      p_category_id: input.data.categoryId,
      p_reason: input.data.reason,
    });
    if (error) throw error;
    refresh();
    return ok(undefined, "Request sent");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function cancelAssetRequest(companyId: string, requestId: string): Promise<ActionResult> {
  if (!id.safeParse(requestId).success) return fail("Request not found");
  try {
    const { supabase } = await requireCapability(companyId, "assets.self");
    const { error } = await supabase.rpc("cancel_asset_request", { p_request_id: requestId });
    if (error) throw error;
    refresh();
    return ok(undefined, "Request cancelled");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function respondToRecovery(
  companyId: string,
  recoveryId: string,
  response: string,
): Promise<ActionResult> {
  const input = z.object({ id: z.uuid(), response: z.string().trim().min(3, "Write your response").max(1000) });
  const parsed = input.safeParse({ id: recoveryId, response });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "assets.self");
    const { error } = await supabase.rpc("respond_asset_recovery", {
      p_recovery_id: parsed.data.id,
      p_response: parsed.data.response,
    });
    if (error) throw error;
    refresh();
    return ok(undefined, "Response sent to HR");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

/** Approver (or admin) decides an asset request; the generic approvals inbox calls this. */
export async function decideAssetRequest(
  companyId: string,
  requestId: string,
  approve: boolean,
  note?: string,
): Promise<ActionResult> {
  if (!id.safeParse(requestId).success) return fail("Request not found");
  try {
    const { supabase } = await requireCapability(companyId, "approvals.view");
    const { error } = await supabase.rpc("decide_asset_request", {
      p_request_id: requestId,
      p_approve: approve,
      p_note: note?.trim() || undefined,
    });
    if (error) throw error;
    revalidatePath("/approvals");
    return ok(undefined, approve ? "Approved: an admin will hand it over" : "Rejected");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

// ---------------------------------------------------------------------------------------------------------
// Admins: the register
// ---------------------------------------------------------------------------------------------------------

export async function saveAsset(
  _prev: ActionResult<{ id: string }> | null,
  form: FormData,
): Promise<ActionResult<{ id: string }>> {
  const companyId = String(form.get("companyId") ?? "");
  const assetId = String(form.get("assetId") ?? "") || null;
  const read = (k: string) => (form.get(k) as string | null) ?? "";
  const input = assetSchema.safeParse({
    tag: read("tag"),
    categoryId: read("categoryId"),
    name: read("name"),
    make: read("make"),
    model: read("model"),
    serialNo: read("serialNo"),
    warrantyUntil: read("warrantyUntil"),
    location: read("location"),
    condition: read("condition") || "new",
    notes: read("notes"),
    purchaseDate: read("purchaseDate"),
    cost: read("cost"),
    vendor: read("vendor"),
    invoiceNo: read("invoiceNo"),
  });
  if (!input.success) return fail(firstIssue(input.error));
  if (assetId && !id.safeParse(assetId).success) return fail("Asset not found");
  const v = input.data;
  const n = (s: string) => s || null;
  try {
    const { supabase } = await requireCapability(companyId, "assets.manage");
    const fields = {
      tag: v.tag,
      category_id: v.categoryId,
      name: v.name,
      make: n(v.make),
      model: n(v.model),
      serial_no: n(v.serialNo),
      warranty_until: n(v.warrantyUntil),
      location: n(v.location),
      notes: n(v.notes),
    };
    let savedId = assetId;
    if (assetId) {
      const { error } = await supabase.from("assets").update(fields).eq("id", assetId).eq("company_id", companyId);
      if (error) throw error;
    } else {
      const { data, error } = await supabase
        .from("assets")
        .insert({ ...fields, company_id: companyId, condition: v.condition })
        .select("id")
        .single();
      if (error) throw error;
      savedId = data.id;
    }
    const money = {
      purchase_date: n(v.purchaseDate),
      cost: v.cost ? Number(v.cost) : null,
      vendor: n(v.vendor),
      invoice_no: n(v.invoiceNo),
    };
    const { data: existing } = await supabase
      .from("asset_financials")
      .select("asset_id")
      .eq("asset_id", savedId!)
      .maybeSingle();
    if (existing) {
      const { error } = await supabase.from("asset_financials").update(money).eq("asset_id", savedId!);
      if (error) throw error;
    } else if (Object.values(money).some((x) => x !== null)) {
      const { error } = await supabase
        .from("asset_financials")
        .insert({ ...money, asset_id: savedId!, company_id: companyId });
      if (error) throw error;
    }
    refresh();
    return ok({ id: savedId! }, assetId ? "Asset saved" : `Added ${v.tag} to the register`);
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function assignAsset(
  companyId: string,
  input: { assetId: string; employeeId: string; assignedOn?: string; expectedReturn?: string; requestId?: string },
): Promise<ActionResult> {
  const parsed = z
    .object({
      assetId: z.uuid(),
      employeeId: z.uuid("Choose a person"),
      assignedOn: isoDate.optional().or(z.literal("")),
      expectedReturn: isoDate.optional().or(z.literal("")),
      requestId: z.uuid().optional().or(z.literal("")),
    })
    .safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "assets.manage");
    const { error } = await supabase.rpc("assign_asset", {
      p_asset_id: parsed.data.assetId,
      p_employee_id: parsed.data.employeeId,
      p_assigned_on: parsed.data.assignedOn || undefined,
      p_expected_return: parsed.data.expectedReturn || undefined,
      p_request_id: parsed.data.requestId || undefined,
    });
    if (error) throw error;
    refresh();
    return ok(undefined, "Handed over. They will be asked to confirm receipt.");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function returnAsset(
  companyId: string,
  input: { assignmentId: string; returnedOn: string; condition: string; wiped: boolean; notes?: string },
): Promise<ActionResult<{ status: string }>> {
  const parsed = z
    .object({
      assignmentId: z.uuid(),
      returnedOn: isoDate,
      condition: z.enum(CONDITIONS, "Record the condition"),
      wiped: z.boolean(),
      notes: z.string().max(1000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "assets.manage");
    const { data, error } = await supabase.rpc("return_asset", {
      p_assignment_id: parsed.data.assignmentId,
      p_returned_on: parsed.data.returnedOn,
      p_condition: parsed.data.condition,
      p_wiped: parsed.data.wiped,
      p_notes: parsed.data.notes || undefined,
    });
    if (error) throw error;
    refresh();
    return ok(
      { status: data as string },
      data === "in_stock"
        ? "Returned and back in stock"
        : "Returned. It stays out of stock until it is wiped or repaired.",
    );
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function recordAssetEvent(
  companyId: string,
  input: { assetId: string; kind: string; note?: string; cost?: string; reason?: string },
): Promise<ActionResult> {
  const parsed = z
    .object({
      assetId: z.uuid(),
      kind: z.enum(EVENT_KINDS),
      note: z.string().max(1000).optional(),
      cost: z
        .string()
        .regex(/^\d{1,12}(\.\d{1,2})?$/, "Use a number like 1500.00")
        .optional()
        .or(z.literal("")),
      reason: z.enum(RETIRED_REASONS).optional().or(z.literal("")),
    })
    .safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "assets.manage");
    const { error } = await supabase.rpc("record_asset_event", {
      p_asset_id: parsed.data.assetId,
      p_kind: parsed.data.kind,
      p_note: parsed.data.note?.trim() || undefined,
      p_cost: parsed.data.cost ? Number(parsed.data.cost) : undefined,
      p_retired_reason: parsed.data.reason || undefined,
    });
    if (error) throw error;
    refresh();
    return ok(undefined, "Recorded");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function proposeRecovery(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const companyId = String(form.get("companyId") ?? "");
  const parsed = recoverySchema.safeParse({
    assignmentId: form.get("assignmentId"),
    kind: form.get("kind"),
    lossAmount: form.get("lossAmount"),
    amount: form.get("amount"),
    basis: form.get("basis"),
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "assets.manage");
    const { error } = await supabase.rpc("propose_asset_recovery", {
      p_assignment_id: parsed.data.assignmentId,
      p_kind: parsed.data.kind,
      p_loss_amount: Number(parsed.data.lossAmount),
      p_amount: Number(parsed.data.amount),
      p_basis: parsed.data.basis,
    });
    if (error) throw error;
    refresh();
    return ok(undefined, "Proposed. The employee has been told and can respond.");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function decideRecovery(
  companyId: string,
  input: { recoveryId: string; decision: "recover" | "waive"; note?: string; month?: string },
): Promise<ActionResult> {
  const parsed = z
    .object({
      recoveryId: z.uuid(),
      decision: z.enum(["recover", "waive"]),
      note: z.string().max(500).optional(),
      month: z
        .string()
        .regex(/^\d{4}-\d{2}$/, "Choose a month")
        .optional()
        .or(z.literal("")),
    })
    .safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "assets.manage");
    const { error } = await supabase.rpc("decide_asset_recovery", {
      p_recovery_id: parsed.data.recoveryId,
      p_decision: parsed.data.decision,
      p_note: parsed.data.note?.trim() || undefined,
      p_month: parsed.data.month ? `${parsed.data.month}-01` : undefined,
    });
    if (error) throw error;
    refresh();
    return ok(
      undefined,
      parsed.data.decision === "waive"
        ? "Waived"
        : parsed.data.month
          ? "Added as a payroll deduction"
          : "Will be recovered in the final settlement",
    );
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function saveCategory(
  companyId: string,
  categoryId: string | null,
  input: z.input<typeof categorySchema>,
): Promise<ActionResult> {
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (categoryId && !id.safeParse(categoryId).success) return fail("Category not found");
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(companyId, "assets.manage");
    const fields = {
      name: v.name,
      needs_serial: v.needsSerial,
      returnable: v.returnable,
      wipe_on_return: v.wipeOnReturn,
      perquisite_flag: v.perquisiteFlag,
      active: v.active,
    };
    const { error } = categoryId
      ? await supabase.from("asset_categories").update(fields).eq("id", categoryId).eq("company_id", companyId)
      : await supabase.from("asset_categories").insert({ ...fields, code: v.code, company_id: companyId });
    if (error) throw error;
    refresh();
    return ok(undefined, "Category saved");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function saveAssetSettings(
  companyId: string,
  input: { recoveryResponseDays: number; warrantyNoticeDays: number },
): Promise<ActionResult> {
  const parsed = z
    .object({
      recoveryResponseDays: z.number().int().min(1, "At least 1 day").max(30, "At most 30 days"),
      warrantyNoticeDays: z.number().int().min(0).max(180, "At most 180 days"),
    })
    .safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "assets.manage");
    const { error } = await supabase
      .from("asset_settings")
      .update({
        recovery_response_days: parsed.data.recoveryResponseDays,
        warranty_notice_days: parsed.data.warrantyNoticeDays,
      })
      .eq("company_id", companyId);
    if (error) throw error;
    refresh();
    return ok(undefined, "Settings saved");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

// ---------------------------------------------------------------------------------------------------------
// Import and export
// ---------------------------------------------------------------------------------------------------------

export interface AssetImportPreview {
  rows: Record<string, string>[];
  errors: ImportRowError[];
}

const csvInput = z.object({ companyId: z.uuid(), csv: z.string().max(2_000_000, "The file is too large") });

function readImport(csv: string) {
  const { headers, rows } = csvToObjects(csv);
  for (const required of ["tag", "category", "name"]) {
    if (!headers.includes(required)) throw new Error(`The file needs a "${required}" column. Download the template.`);
  }
  if (rows.length === 0) throw new Error("The file has no rows.");
  if (rows.length > 2000) throw new Error("Import at most 2000 rows at a time.");
  // Free text is neutralised on the way in (formula injection).
  return rows.map((r) =>
    Object.fromEntries(
      IMPORT_COLUMNS.map((c) => [
        c,
        ["name", "make", "model", "vendor", "location", "notes"].includes(c)
          ? neutralise(r[c] ?? "")
          : (r[c] ?? "").trim(),
      ]),
    ),
  );
}

async function runImport(companyId: string, csv: string, commit: boolean): Promise<ActionResult<AssetImportPreview>> {
  const input = csvInput.safeParse({ companyId, csv });
  if (!input.success) return fail(firstIssue(input.error));
  try {
    const rows = readImport(csv);
    const local = validateImportRows(rows);
    if (local.length) return ok({ rows, errors: local });
    const { supabase } = await requireCapability(companyId, "assets.manage");
    const { data, error } = await supabase.rpc("import_assets", {
      p_company_id: companyId,
      p_rows: rows,
      p_commit: commit,
    });
    if (error) throw error;
    const errors = (data ?? []).map((e) => ({ row: e.row_no, field: e.field, message: e.message }));
    if (commit && !errors.length) refresh();
    return ok({ rows, errors }, commit && !errors.length ? `Imported ${rows.length} assets` : undefined);
  } catch (error) {
    return fail(error instanceof Error && error.message.startsWith("The file") ? error.message : friendlyError(error));
  }
}

export async function previewAssetImport(companyId: string, csv: string): Promise<ActionResult<AssetImportPreview>> {
  try {
    await requireCapability(companyId, "assets.manage");
  } catch (error) {
    return fail(friendlyError(error));
  }
  return runImport(companyId, csv, false);
}

export async function commitAssetImport(companyId: string, csv: string): Promise<ActionResult<AssetImportPreview>> {
  try {
    await requireCapability(companyId, "assets.manage");
  } catch (error) {
    return fail(friendlyError(error));
  }
  return runImport(companyId, csv, true);
}

/** The register as CSV, with current holder and cost (admins only). Every cell neutralised; audited. */
export async function exportAssets(companyId: string): Promise<ActionResult<{ csv: string; fileName: string }>> {
  try {
    const { supabase } = await requireCapability(companyId, "assets.manage");
    const [{ data: assets, error }, { data: people }] = await Promise.all([
      supabase
        .from("assets")
        .select(
          "id, tag, name, make, model, serial_no, status, condition, location, warranty_until, asset_categories(code), asset_financials(purchase_date, cost, vendor, invoice_no), asset_assignments(employee_id, assigned_on, returned_on)",
        )
        .eq("company_id", companyId)
        .order("tag"),
      supabase.rpc("company_directory", { p_company_id: companyId }),
    ]);
    if (error) throw error;
    const byEmployee = new Map((people ?? []).map((p) => [p.employee_id, p]));
    const rows = (assets ?? []).map((a) => {
      const open = a.asset_assignments.find((x) => !x.returned_on);
      const holder = open ? byEmployee.get(open.employee_id) : undefined;
      const f = a.asset_financials[0];
      return [
        a.tag,
        a.asset_categories?.code ?? "",
        a.name,
        a.make,
        a.model,
        a.serial_no,
        a.status,
        a.condition,
        a.location,
        a.warranty_until,
        holder ? `${holder.full_name} (${holder.code})` : "",
        open?.assigned_on ?? "",
        f?.purchase_date ?? "",
        f?.cost ?? "",
        f?.vendor ?? "",
        f?.invoice_no ?? "",
      ];
    });
    await audit({ companyId, action: "assets.exported", entity: "assets", details: { rows: rows.length } });
    return ok({
      csv: toCsv([
        [
          "tag",
          "category",
          "name",
          "make",
          "model",
          "serial_no",
          "status",
          "condition",
          "location",
          "warranty_until",
          "holder",
          "assigned_on",
          "purchase_date",
          "cost",
          "vendor",
          "invoice_no",
        ],
        ...rows,
      ]),
      fileName: "asset-register.csv",
    });
  } catch (error) {
    return fail(friendlyError(error));
  }
}
