"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { errorHint, fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { requireCapability } from "@/lib/auth/require";
import { getSession } from "@/lib/auth/session";
import { addDays, todayIn, type IsoDate } from "@/lib/dates";
import { encryptPii, last4 } from "@/lib/crypto/pii";
import { csvToObjects } from "@/lib/csv";
import { checkFile, signedUrl, uploadFile } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

import { firstIssue } from "../auth/schemas";
import { createAndSendInvitation } from "../invitations/send";
import { privateSchema, validateRows, type EmployeeRow, type RowError } from "./schemas";

type Client = Awaited<ReturnType<typeof createClient>>;

function toDbRows(rows: EmployeeRow[]) {
  return rows.map((r) => ({
    email: r.email,
    code: r.code,
    department: r.department || null,
    designation: r.designation || null,
    manager_code: r.manager_code || null,
    work_state: r.work_state ?? null,
    work_week: r.work_week || null,
    join_date: r.join_date,
  }));
}

async function dbCheck(supabase: Client, companyId: string, rows: EmployeeRow[], commit: boolean): Promise<RowError[]> {
  const { data, error } = await supabase.rpc("import_employees", {
    p_company_id: companyId,
    p_rows: toDbRows(rows),
    p_commit: commit,
  });
  if (error) throw error;
  return (data ?? []).map((e) => ({ row: e.row_no, field: e.field, message: e.message }));
}

/**
 * Accounts for people who have none yet. They cannot sign in (no password) until they accept their
 * invitation, which lets them choose one. Marked `provisioned` so acceptance knows it may set it.
 */
async function provisionAccounts(rows: EmployeeRow[]) {
  const admin = createAdminClient();
  const emails = rows.map((r) => r.email);
  const { data: existing } = await admin.from("profiles").select("email").in("email", emails);
  const have = new Set((existing ?? []).map((p) => p.email));
  for (const r of rows.filter((x) => !have.has(x.email))) {
    const { error } = await admin.auth.admin.createUser({
      email: r.email,
      email_confirm: true,
      user_metadata: { full_name: r.full_name || "" },
      app_metadata: { provisioned: true },
    });
    if (error && !/already/i.test(error.message)) throw error;
  }
}

/**
 * Invite people who have no account in the company yet. Someone joining later than the company's "days before
 * joining" window is invited by the daily job when the window opens (an invitation link expires after 7 days).
 */
async function inviteNewPeople(
  supabase: Client,
  companyId: string,
  companyName: string,
  invitedBy: string,
  rows: EmployeeRow[],
  today: string,
) {
  const { data: settings } = await supabase
    .from("onboarding_settings")
    .select("invite_days_before")
    .eq("company_id", companyId)
    .maybeSingle();
  const cutoff = addDays(today as IsoDate, settings?.invite_days_before ?? 7);
  const emails = rows.filter((r) => r.join_date <= cutoff).map((r) => r.email);
  if (!emails.length) return 0;
  const { data } = await supabase
    .from("memberships")
    .select("status, role, profiles!inner(email)")
    .eq("company_id", companyId)
    .eq("status", "invited")
    .in("profiles.email", emails);
  for (const m of data ?? []) {
    await createAndSendInvitation(supabase, {
      companyId,
      companyName,
      email: m.profiles.email,
      role: m.role,
      invitedBy,
    });
  }
  return data?.length ?? 0;
}

/** Validate, provision accounts, save everything in one database transaction, then invite. */
async function saveRows(companyId: string, rows: EmployeeRow[]) {
  const { supabase, session, membership } = await requireCapability(companyId, "people.manage");
  const before = await dbCheck(supabase, companyId, rows, false);
  if (before.length) return { errors: before, invited: 0 };
  await provisionAccounts(rows);
  const errors = await dbCheck(supabase, companyId, rows, true);
  if (errors.length) return { errors, invited: 0 };
  const invited = await inviteNewPeople(
    supabase,
    companyId,
    membership.name,
    session.userId,
    rows,
    todayIn(membership.timezone),
  );
  return { errors: [], invited };
}

export interface ImportPreview {
  rows: Record<string, string>[];
  errors: RowError[];
}

const csvInput = z.object({ companyId: z.uuid(), csv: z.string().max(2_000_000, "The file is too large") });

function readCsv(csv: string) {
  const { headers, rows } = csvToObjects(csv);
  for (const required of ["email", "code", "join_date"]) {
    if (!headers.includes(required)) throw new Error(`The file needs a "${required}" column. Download the template.`);
  }
  if (rows.length === 0) throw new Error("The file has no rows.");
  if (rows.length > 2000) throw new Error("Import at most 2000 rows at a time.");
  return rows;
}

/** Check a CSV without saving anything. */
export async function previewImport(companyId: string, csv: string): Promise<ActionResult<ImportPreview>> {
  const input = csvInput.safeParse({ companyId, csv });
  if (!input.success) return fail(firstIssue(input.error));
  try {
    const raw = readCsv(csv);
    const { rows, errors } = validateRows(raw);
    if (errors.length) return ok({ rows: raw, errors });
    const { supabase } = await requireCapability(companyId, "people.manage");
    return ok({ rows: raw, errors: await dbCheck(supabase, companyId, rows, false) });
  } catch (error) {
    return fail(error instanceof Error && error.message.startsWith("The file") ? error.message : friendlyError(error));
  }
}

/** Save a CSV: all rows or none. */
export async function commitImport(
  companyId: string,
  csv: string,
): Promise<ActionResult<{ imported: number; errors: RowError[] }>> {
  const input = csvInput.safeParse({ companyId, csv });
  if (!input.success) return fail(firstIssue(input.error));
  try {
    const raw = readCsv(csv);
    const { rows, errors } = validateRows(raw);
    if (errors.length) return ok({ imported: 0, errors });
    const result = await saveRows(companyId, rows);
    if (result.errors.length) return ok({ imported: 0, errors: result.errors });
    revalidatePath("/people");
    return ok(
      { imported: rows.length, errors: [] },
      `Imported ${rows.length} people; ${result.invited} invited by email`,
    );
  } catch (error) {
    return fail(error instanceof Error && error.message.startsWith("The file") ? error.message : friendlyError(error));
  }
}

export async function addEmployee(
  _prev: ActionResult<{ errors: RowError[] }> | null,
  form: FormData,
): Promise<ActionResult<{ errors: RowError[] }>> {
  const companyId = String(form.get("companyId") ?? "");
  const raw = Object.fromEntries(
    [
      "email",
      "full_name",
      "code",
      "department",
      "designation",
      "manager_code",
      "work_state",
      "work_week",
      "join_date",
    ].map((k) => [k, String(form.get(k) ?? "")]),
  );
  const { rows, errors } = validateRows([raw]);
  if (errors.length) return ok({ errors });
  let invited = 0;
  try {
    const result = await saveRows(companyId, rows);
    if (result.errors.length) return ok({ errors: result.errors });
    invited = result.invited;
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/people");
  return ok(
    { errors: [] },
    invited
      ? `${rows[0]!.email} added and invited`
      : `${rows[0]!.email} added. The invitation goes out a few days before they join.`,
  );
}

const jobSchema = z.object({
  companyId: z.uuid(),
  employeeId: z.uuid(),
  full_name: z.string().trim().min(1, "Enter a name").max(120),
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/, "Use letters, digits, - or _ (max 20)"),
  department_id: z.union([z.uuid(), z.literal("")]),
  designation: z.string().trim().max(100),
  manager_id: z.union([z.uuid(), z.literal("")]),
  work_week_id: z.union([z.uuid(), z.literal("")]),
  work_state: z.union([
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, "Use a two-letter state code"),
    z.literal(""),
  ]),
  join_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a join date"),
  exit_date: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]),
  replacement_id: z.union([z.uuid(), z.literal("")]).optional(),
});

export async function updateEmployee(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = jobSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "people.manage");
    if (v.exit_date && v.replacement_id) {
      const { error } = await supabase.rpc("reassign_reports", {
        p_from_employee: v.employeeId,
        p_to_employee: v.replacement_id,
      });
      if (error) return fail(friendlyError(error));
    }
    const { data: emp, error } = await supabase
      .from("employees")
      .update({
        code: v.code,
        department_id: v.department_id || null,
        designation: v.designation || null,
        manager_id: v.manager_id || null,
        work_week_id: v.work_week_id || null,
        work_state: v.work_state || null,
        join_date: v.join_date,
        exit_date: v.exit_date || null,
      })
      .eq("id", v.employeeId)
      .eq("company_id", v.companyId)
      .select("membership_id")
      .single();
    if (error) return fail(friendlyError(error), errorHint(error));

    // Names live on the profile, which only its owner can update: change it with the service role,
    // now that the admin has been authorised for this employee's company.
    const admin = createAdminClient();
    const { data: m } = await admin.from("memberships").select("user_id").eq("id", emp.membership_id).single();
    if (m) await admin.from("profiles").update({ full_name: v.full_name }).eq("id", m.user_id);
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath(`/people/${v.employeeId}`);
  revalidatePath("/people");
  return ok(undefined, "Saved");
}

const termsSchema = z
  .object({
    companyId: z.uuid(),
    employeeId: z.uuid(),
    employment_type: z.enum(["permanent", "probation", "fixed_term", "intern", "consultant"]),
    probation_end: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]),
    contract_end: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]),
    notice_days: z.union([
      z.coerce.number().int().min(0, "Notice: 0 to 365 days").max(365, "Notice: 0 to 365 days"),
      z.literal(""),
    ]),
    grade: z.string().trim().max(40, "Grade: at most 40 characters"),
    skill_category: z.enum(["", "unskilled", "semi_skilled", "skilled", "highly_skilled"]),
  })
  .refine((v) => v.employment_type !== "fixed_term" || v.contract_end, {
    message: "A fixed-term contract needs an end date",
  });

/** Employment terms used by letters, onboarding and (later) exit: type, probation, contract end, notice, grade. */
export async function updateEmploymentTerms(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = termsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "people.manage");
    const { error } = await supabase
      .from("employees")
      .update({
        employment_type: v.employment_type,
        probation_end: v.probation_end || null,
        contract_end: v.contract_end || null,
        notice_days: v.notice_days === "" ? null : v.notice_days,
        grade: v.grade || null,
        skill_category: v.skill_category || null,
      })
      .eq("id", v.employeeId)
      .eq("company_id", v.companyId);
    if (error) {
      if (
        error.message.includes("employees_probation_after_join") ||
        error.message.includes("employees_contract_after_join")
      )
        return fail("End dates must be on or after the join date.");
      return fail(friendlyError(error));
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath(`/people/${v.employeeId}`);
  return ok(undefined, "Employment terms saved");
}

export async function savePrivateDetails(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const companyId = String(form.get("companyId") ?? "");
  const employeeId = String(form.get("employeeId") ?? "");
  const parsed = privateSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(companyId, "people.private");
    // Blank PAN / account = keep what is stored (we never show the full value to fill the form).
    const update: Database["public"]["Tables"]["employee_private"]["Update"] = {
      date_of_birth: v.date_of_birth || null,
      ifsc: v.ifsc || null,
      uan: v.uan || null,
      esi_number: v.esi_number || null,
    };
    if (v.pan) Object.assign(update, { pan: encryptPii(v.pan), pan_last4: last4(v.pan) });
    if (v.bank_account)
      Object.assign(update, { bank_account: encryptPii(v.bank_account), bank_account_last4: last4(v.bank_account) });

    const { data: existing } = await supabase
      .from("employee_private")
      .select("employee_id")
      .eq("employee_id", employeeId)
      .maybeSingle();
    const { error } = existing
      ? await supabase.from("employee_private").update(update).eq("employee_id", employeeId)
      : await supabase.from("employee_private").insert({ employee_id: employeeId, company_id: companyId, ...update });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath(`/people/${employeeId}`);
  return ok(undefined, "Private details saved");
}

const docSchema = z.object({
  companyId: z.uuid(),
  employeeId: z.uuid(),
  type: z.enum([
    "id_proof",
    "address_proof",
    "offer_letter",
    "contract",
    "education",
    "payslip",
    "other",
    "pan_card",
    "aadhaar_masked",
    "photo",
    "bank_proof",
    "previous_employment",
    "pf_form_11",
    "pf_form_2",
    "gratuity_form_f",
    "esic_declaration",
    "bgv_report",
  ]),
  title: z.string().trim().min(1, "Give the document a title").max(120),
});

export async function uploadDocument(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = docSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const file = form.get("file");
  if (!(file instanceof File)) return fail("Choose a file.");
  const problem = checkFile("documents", file);
  if (problem) return fail(problem);
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "people.private");
    // Confirm the employee is in this company before writing anything to storage.
    const { data: emp } = await supabase
      .from("employees")
      .select("id")
      .eq("id", v.employeeId)
      .eq("company_id", v.companyId)
      .maybeSingle();
    if (!emp) return fail("Employee not found.");
    const path = await uploadFile("documents", v.companyId, v.employeeId, file);
    const { error } = await supabase
      .from("documents")
      .insert({ company_id: v.companyId, employee_id: v.employeeId, type: v.type, title: v.title, storage_path: path });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath(`/people/${v.employeeId}`);
  return ok(undefined, "Document uploaded");
}

/** A 60-second download link, if the caller may read the document (row-level security decides). */
export async function documentLink(documentId: string): Promise<ActionResult<string>> {
  if (!z.uuid().safeParse(documentId).success) return fail("Not found.");
  const supabase = await createClient();
  const { data: doc } = await supabase.from("documents").select("storage_path").eq("id", documentId).maybeSingle();
  if (!doc) return fail("Not found.");
  const url = await signedUrl("documents", doc.storage_path, 60);
  return url ? ok(url) : fail("Could not create a download link.");
}

export async function archiveDocument(companyId: string, documentId: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "people.private");
    const { data, error } = await supabase
      .from("documents")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", documentId)
      .eq("company_id", companyId)
      .select("employee_id")
      .single();
    if (error) return fail(friendlyError(error));
    revalidatePath(`/people/${data.employee_id}`);
  } catch (error) {
    return fail(friendlyError(error));
  }
  return ok(undefined, "Document archived");
}

/** Employees change their own photo; admins can change anyone's. */
export async function uploadPhoto(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const companyId = String(form.get("companyId") ?? "");
  const employeeId = String(form.get("employeeId") ?? "");
  const file = form.get("file");
  if (!(file instanceof File)) return fail("Choose a photo.");
  const problem = checkFile("photos", file);
  if (problem) return fail(problem);
  const session = await getSession();
  if (!session) return fail("Please sign in again.");
  const supabase = await createClient();
  const { data: mine } = await supabase.rpc("my_employee_id", { p_company_id: companyId });
  const { data: isAdmin } = await supabase.rpc("is_company_admin", { p_company_id: companyId });
  if (mine !== employeeId && !isAdmin) return fail("You can change only your own photo.");
  try {
    const path = await uploadFile("photos", companyId, employeeId, file);
    const { error } = await supabase.from("employees").update({ photo_path: path }).eq("id", employeeId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath(`/people/${employeeId}`);
  revalidatePath("/people");
  return ok(undefined, "Photo updated");
}

// Departments -----------------------------------------------------------------------------------

const deptSchema = z.object({ companyId: z.uuid(), name: z.string().trim().min(1, "Enter a name").max(80) });

export async function createDepartment(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = deptSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(parsed.data.companyId, "people.manage");
    const { error } = await supabase
      .from("departments")
      .insert({ company_id: parsed.data.companyId, name: parsed.data.name });
    if (error) return fail(error.code === "23505" ? "A department with that name exists." : friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/departments");
  return ok(undefined, "Department added");
}

export async function renameDepartment(companyId: string, id: string, name: string): Promise<ActionResult> {
  const parsed = deptSchema.safeParse({ companyId, name });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await requireCapability(companyId, "people.manage");
    const { error } = await supabase
      .from("departments")
      .update({ name: parsed.data.name })
      .eq("id", id)
      .eq("company_id", companyId);
    if (error) return fail(error.code === "23505" ? "A department with that name exists." : friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/departments");
  return ok(undefined, "Renamed");
}

export async function deleteDepartment(companyId: string, id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "people.manage");
    const { error } = await supabase.from("departments").delete().eq("id", id).eq("company_id", companyId);
    if (error)
      return fail(
        error.code === "23503" ? "People are still in this department. Move them first." : friendlyError(error),
      );
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/departments");
  return ok(undefined, "Department removed");
}
