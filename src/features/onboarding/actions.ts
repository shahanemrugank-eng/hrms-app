"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { errorHint, fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { requireCapability } from "@/lib/auth/require";
import { encryptPii } from "@/lib/crypto/pii";
import { todayIn } from "@/lib/dates";
import { checkFile, signedUrl, uploadFile } from "@/lib/storage";

import { firstIssue } from "../auth/schemas";
import { createAndSendInvitation } from "../invitations/send";
import { gatherLetterFacts } from "./facts";
import { renderLetterPdf } from "./letter-pdf";
import { LETTER_KINDS, letterFields, letterReference, PLACEHOLDERS, renderLetter, type LetterKind } from "./letters";
import { buildPayload, FORM_SECTIONS, type FormSection } from "./schemas";

const uuid = z.uuid();
const ids = z.object({ companyId: uuid, taskId: uuid });

function refresh() {
  revalidatePath("/welcome");
  revalidatePath("/onboarding", "layout");
}

// --- The joiner -------------------------------------------------------------------------------------------------

/** Save one of the joiner's forms for review. PAN and bank account are encrypted before they leave this server. */
export async function saveOnboardingForm(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = ids.extend({ section: z.enum(FORM_SECTIONS) }).safeParse({
    companyId: form.get("companyId"),
    taskId: form.get("taskId"),
    section: form.get("section"),
  });
  if (!parsed.success) return fail("Something is missing. Reload the page and try again.");
  const { companyId, taskId, section } = parsed.data;
  try {
    const { supabase, membership } = await requireCapability(companyId, "onboarding.self");
    const built = buildPayload(section as FormSection, form, {
      encrypt: encryptPii,
      today: todayIn(membership.timezone),
    });
    if (!built.ok) return fail(built.error);
    const { error } = await supabase.rpc("save_onboarding_form", {
      p_task_id: taskId,
      p_payload: built.payload as never,
    });
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh();
  return ok(undefined, "Saved for review");
}

/** Upload a file for a task: the joiner's own task, or (admins) any open document task. */
export async function uploadOnboardingDocument(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = ids.safeParse({ companyId: form.get("companyId"), taskId: form.get("taskId") });
  if (!parsed.success) return fail("Something is missing. Reload the page and try again.");
  const file = form.get("file");
  if (!(file instanceof File)) return fail("Choose a file.");
  const problem = checkFile("documents", file);
  if (problem) return fail(problem);
  const { companyId, taskId } = parsed.data;
  try {
    const { supabase } = await requireCapability(companyId, "onboarding.self");
    // Ask the database first; only then write to storage.
    const { data: allowed, error: checkError } = await supabase.rpc("onboarding_upload_allowed", { p_task_id: taskId });
    if (checkError) return fail(friendlyError(checkError));
    if (!allowed) return fail("This task cannot take a file now.");
    const { data: task } = await supabase
      .from("onboarding_tasks")
      .select("employee_id, title")
      .eq("id", taskId)
      .eq("company_id", companyId)
      .single();
    if (!task) return fail("Task not found.");
    const path = await uploadFile("documents", companyId, task.employee_id, file);
    const { error } = await supabase.rpc("attach_onboarding_document", {
      p_task_id: taskId,
      p_title: task.title,
      p_storage_path: path,
    });
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh();
  return ok(undefined, "File uploaded");
}

export async function acknowledgeTask(companyId: string, taskId: string): Promise<ActionResult> {
  if (!ids.safeParse({ companyId, taskId }).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "onboarding.self");
    const { error } = await supabase.rpc("acknowledge_onboarding_task", { p_task_id: taskId });
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh();
  return ok(undefined, "Acknowledged");
}

export async function acknowledgeLetter(companyId: string, letterId: string): Promise<ActionResult> {
  if (!uuid.safeParse(companyId).success || !uuid.safeParse(letterId).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "onboarding.self");
    const { error } = await supabase.rpc("acknowledge_letter", { p_letter_id: letterId });
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh();
  return ok(undefined, "Acknowledged");
}

/** A 60-second link to a document the caller may read (row-level security decides, also before joining). */
export async function onboardingDocumentLink(companyId: string, documentId: string): Promise<ActionResult<string>> {
  if (!uuid.safeParse(companyId).success || !uuid.safeParse(documentId).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "onboarding.self");
    const { data: doc } = await supabase
      .from("documents")
      .select("storage_path")
      .eq("id", documentId)
      .eq("company_id", companyId)
      .maybeSingle();
    if (!doc) return fail("Not found.");
    const url = await signedUrl("documents", doc.storage_path, 60);
    return url ? ok(url) : fail("Could not create a download link.");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

/** Admin, IT and manager tasks. Managers may complete manager tasks for their reports; the database decides. */
export async function completeTask(companyId: string, taskId: string, note?: string): Promise<ActionResult> {
  if (!ids.safeParse({ companyId, taskId }).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "onboarding.self");
    const { error } = await supabase.rpc("complete_onboarding_task", {
      p_task_id: taskId,
      p_note: note?.trim() ? note.trim().slice(0, 500) : undefined,
    });
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh();
  return ok(undefined, "Done");
}

// --- Admins -----------------------------------------------------------------------------------------------------

export async function startOnboarding(companyId: string, employeeId: string): Promise<ActionResult<string>> {
  if (!uuid.safeParse(companyId).success || !uuid.safeParse(employeeId).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "onboarding.manage");
    const { data, error } = await supabase.rpc("start_onboarding", { p_employee_id: employeeId });
    if (error) return fail(friendlyError(error), errorHint(error));
    refresh();
    return ok(data, "Onboarding started");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

const reviewSchema = z.object({
  companyId: uuid,
  taskId: uuid,
  decision: z.enum(["verify", "reject", "waive"]),
  reason: z.string().trim().max(500).optional(),
  confirmMasked: z.boolean().optional(),
});

export async function reviewTask(input: z.input<typeof reviewSchema>): Promise<ActionResult> {
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "onboarding.manage");
    const { error } = await supabase.rpc("review_onboarding_task", {
      p_task_id: v.taskId,
      p_decision: v.decision,
      p_reason: v.reason || undefined,
      p_confirm_masked: v.confirmMasked ?? false,
    });
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh();
  return ok(undefined, v.decision === "verify" ? "Verified" : v.decision === "reject" ? "Sent back" : "Waived");
}

export async function completeCase(companyId: string, caseId: string): Promise<ActionResult> {
  if (!uuid.safeParse(companyId).success || !uuid.safeParse(caseId).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "onboarding.manage");
    const { error } = await supabase.rpc("complete_onboarding", { p_case_id: caseId });
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh();
  return ok(undefined, "Onboarding completed");
}

export async function cancelCase(companyId: string, caseId: string, reason: string): Promise<ActionResult> {
  if (!uuid.safeParse(companyId).success || !uuid.safeParse(caseId).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "onboarding.manage");
    const { error } = await supabase.rpc("cancel_onboarding", { p_case_id: caseId, p_reason: reason.slice(0, 500) });
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh();
  return ok(undefined, "Onboarding cancelled");
}

/** Render the letter from the company's template, store the PDF and record it as issued. */
export async function issueLetter(companyId: string, employeeId: string, kind: LetterKind): Promise<ActionResult> {
  if (!uuid.safeParse(companyId).success || !uuid.safeParse(employeeId).success) return fail("Not found.");
  if (!LETTER_KINDS.includes(kind)) return fail("Unknown letter.");
  try {
    const exitLetter = kind === "relieving" || kind === "experience";
    const { supabase, membership } = await requireCapability(
      companyId,
      exitLetter ? "exit.manage" : "onboarding.manage",
    );
    const today = todayIn(membership.timezone);
    const gathered = await gatherLetterFacts(supabase, companyId, employeeId, kind, today);
    if (!gathered.ok) return fail(gathered.error);
    const { facts, template, count } = gathered;
    facts.letter.reference = letterReference(kind, facts.employee.code, today, count + 1);
    const { values, missing } = letterFields(kind, facts);
    if (missing.length) return fail(`Fill these in first: ${missing.join("; ")}.`, "letter_missing");
    const { text, unknown } = renderLetter(template.body, values);
    if (unknown.length) return fail(`The letter template uses unknown fields: ${unknown.join(", ")}.`);

    const bytes = await renderLetterPdf(template.title, text);
    const file = new File([bytes as BlobPart], `${kind}-letter.pdf`, { type: "application/pdf" });
    const path = await uploadFile("documents", companyId, employeeId, file);
    const { error } = await supabase.rpc("issue_letter", {
      p_employee_id: employeeId,
      p_kind: kind,
      p_title: `${template.title} (${facts.letter.reference})`,
      p_storage_path: path,
      p_reference_no: facts.letter.reference,
    });
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh();
  revalidatePath(`/people/${employeeId}`);
  return ok(undefined, "Letter issued");
}

/** Send the invitation now for someone whose invitation is waiting for the "days before joining" window. */
export async function sendInvitationNow(companyId: string, employeeId: string): Promise<ActionResult> {
  if (!uuid.safeParse(companyId).success || !uuid.safeParse(employeeId).success) return fail("Not found.");
  try {
    const { supabase, session, membership } = await requireCapability(companyId, "people.manage");
    const { data: emp } = await supabase
      .from("employees")
      .select("membership_id, memberships!inner(status, role, profiles!inner(email))")
      .eq("id", employeeId)
      .eq("company_id", companyId)
      .single();
    if (!emp) return fail("Not found.");
    if (emp.memberships.status !== "invited") return fail("This person has already accepted.");
    await createAndSendInvitation(supabase, {
      companyId,
      companyName: membership.name,
      email: emp.memberships.profiles.email,
      role: emp.memberships.role,
      invitedBy: session.userId,
    });
  } catch (error) {
    return fail(friendlyError(error));
  }
  refresh();
  return ok(undefined, "Invitation sent");
}

// --- Settings ---------------------------------------------------------------------------------------------------

const optional = (s: z.ZodString) => z.union([s, z.literal("")]).transform((v) => v || null);
const settingsSchema = z.object({
  companyId: uuid,
  invite_days_before: z.coerce.number().int().min(0, "0 to 7 days").max(7, "0 to 7 days (invitations expire after 7)"),
  legal_name: optional(z.string().trim().min(2).max(200)),
  registered_address: optional(z.string().trim().min(5, "Enter the full address").max(500)),
  registration_no: optional(
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{6,25}$/, "CIN or LLPIN: letters, digits and -"),
  ),
  signatory_name: optional(z.string().trim().min(2).max(120)),
  signatory_designation: optional(z.string().trim().min(2).max(120)),
});

export async function saveOnboardingSettings(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = settingsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { companyId, ...values } = parsed.data;
  try {
    const { supabase } = await requireCapability(companyId, "onboarding.manage");
    const { error } = await supabase.from("onboarding_settings").update(values).eq("company_id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/onboarding");
  return ok(undefined, "Settings saved");
}

const letterTemplateSchema = z.object({
  companyId: uuid,
  id: uuid,
  title: z.string().trim().min(2, "Give it a title").max(120),
  body: z.string().min(20, "The letter is too short").max(20000),
});

export async function saveLetterTemplate(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = letterTemplateSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  const used = [...v.body.matchAll(/\{\{([^}]*)\}\}/g)].map((m) => m[1]!.trim());
  const bad = [...new Set(used)].filter((u) => !(PLACEHOLDERS as readonly string[]).includes(u));
  if (bad.length) return fail(`Unknown fields: ${bad.map((b) => `{{${b}}}`).join(", ")}`);
  try {
    const { supabase } = await requireCapability(v.companyId, "onboarding.manage");
    const { error } = await supabase
      .from("letter_templates")
      .update({ title: v.title, body: v.body.replace(/\r\n/g, "\n") })
      .eq("id", v.id)
      .eq("company_id", v.companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/onboarding");
  return ok(undefined, "Letter template saved");
}

const policySchema = z.object({
  companyId: uuid,
  code: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/),
  title: z.string().trim().min(2, "Give it a title").max(120),
  body: z.string().trim().min(20, "The policy text is too short").max(50000),
  publish: z.literal("on").optional(),
});

/**
 * Save a policy. Once anyone has acknowledged a version its text is frozen, so a changed text becomes a new version
 * (which people acknowledge again from then on).
 */
export async function savePolicy(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = policySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  const body = v.body.replace(/\r\n/g, "\n");
  try {
    const { supabase } = await requireCapability(v.companyId, "onboarding.manage");
    const { data: latest } = await supabase
      .from("company_policies")
      .select("id, version, title, body, active, policy_acknowledgements(count)")
      .eq("company_id", v.companyId)
      .eq("code", v.code)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    const acked = (latest?.policy_acknowledgements?.[0]?.count ?? 0) > 0;
    const changed = !latest || latest.body !== body || latest.title !== v.title;
    if (latest && acked && changed) {
      const { error } = await supabase.from("company_policies").insert({
        company_id: v.companyId,
        code: v.code,
        title: v.title,
        body,
        version: latest.version + 1,
        active: !!v.publish,
      });
      if (error) return fail(friendlyError(error));
    } else if (latest) {
      const { error } = await supabase
        .from("company_policies")
        .update({ title: v.title, body, active: !!v.publish })
        .eq("id", latest.id);
      if (error) return fail(friendlyError(error));
    } else {
      const { error } = await supabase
        .from("company_policies")
        .insert({ company_id: v.companyId, code: v.code, title: v.title, body, active: !!v.publish });
      if (error) return fail(friendlyError(error));
    }
    // One published version per policy: publishing the newest retires the older ones.
    if (v.publish) {
      const { data: newest } = await supabase
        .from("company_policies")
        .select("version")
        .eq("company_id", v.companyId)
        .eq("code", v.code)
        .order("version", { ascending: false })
        .limit(1)
        .single();
      if (newest)
        await supabase
          .from("company_policies")
          .update({ active: false })
          .eq("company_id", v.companyId)
          .eq("code", v.code)
          .lt("version", newest.version)
          .eq("active", true);
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/onboarding");
  return ok(undefined, v.publish ? "Policy published" : "Policy saved as a draft");
}

const itemSchema = z.object({
  companyId: uuid,
  id: uuid,
  required: z.boolean(),
  due_offset_days: z.number().int().min(-60).max(365),
});

export async function updateTemplateItem(input: z.input<typeof itemSchema>): Promise<ActionResult> {
  const parsed = itemSchema.safeParse(input);
  if (!parsed.success) return fail("Due days: -60 to 365.");
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "onboarding.manage");
    const { error } = await supabase
      .from("onboarding_template_items")
      .update({ required: v.required, due_offset_days: v.due_offset_days })
      .eq("id", v.id)
      .eq("company_id", v.companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/onboarding");
  return ok(undefined, "Saved");
}

export async function removeTemplateItem(companyId: string, id: string): Promise<ActionResult> {
  if (!uuid.safeParse(companyId).success || !uuid.safeParse(id).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "onboarding.manage");
    const { error } = await supabase
      .from("onboarding_template_items")
      .delete()
      .eq("id", id)
      .eq("company_id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/onboarding");
  return ok(undefined, "Removed from the template");
}

const newItemSchema = z.object({
  companyId: uuid,
  templateId: uuid,
  title: z.string().trim().min(2, "Give the item a title").max(120),
  kind: z.enum(["task", "document"]),
  owner: z.enum(["joiner", "admin", "it", "manager"]),
  required: z.literal("on").optional(),
  due_offset_days: z.coerce.number().int().min(-60, "Due days: -60 to 365").max(365, "Due days: -60 to 365"),
});

export async function addTemplateItem(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = newItemSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  if (v.kind === "task" && v.owner === "joiner") return fail("A task for the joiner must be a document to upload.");
  try {
    const { supabase } = await requireCapability(v.companyId, "onboarding.manage");
    const { data: last } = await supabase
      .from("onboarding_template_items")
      .select("sort")
      .eq("template_id", v.templateId)
      .order("sort", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { error } = await supabase.from("onboarding_template_items").insert({
      company_id: v.companyId,
      template_id: v.templateId,
      title: v.title,
      kind: v.kind,
      document_type: v.kind === "document" ? "other" : null,
      owner: v.owner,
      required: !!v.required,
      due_offset_days: v.due_offset_days,
      sort: (last?.sort ?? 0) + 10,
    });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/onboarding");
  return ok(undefined, "Added to the template");
}
