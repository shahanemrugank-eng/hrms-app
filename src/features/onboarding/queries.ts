import "server-only";

import { compareDates, type IsoDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export type TaskStatus = "pending" | "submitted" | "verified" | "rejected" | "waived";
export type TaskOwner = "joiner" | "admin" | "it" | "manager";

export interface OnboardingTask {
  id: string;
  title: string;
  kind: "document" | "form" | "acknowledgement" | "letter" | "task";
  formSection: string | null;
  documentType: string | null;
  policyCode: string | null;
  letterKind: string | null;
  owner: TaskOwner;
  required: boolean;
  dueOn: IsoDate;
  status: TaskStatus;
  documentId: string | null;
  submissionId: string | null;
  note: string | null;
  reason: string | null;
}

export const OWNER_LABEL: Record<TaskOwner, string> = {
  joiner: "Joiner",
  admin: "HR",
  it: "IT",
  manager: "Manager",
};

export const isDone = (s: TaskStatus) => s === "verified" || s === "waived";

const TASK_COLUMNS =
  "id, title, kind, form_section, document_type, policy_code, letter_kind, owner, required, due_on, status, document_id, submission_id, note, reason, sort";

type TaskRow = {
  id: string;
  title: string;
  kind: string;
  form_section: string | null;
  document_type: string | null;
  policy_code: string | null;
  letter_kind: string | null;
  owner: string;
  required: boolean;
  due_on: string;
  status: string;
  document_id: string | null;
  submission_id: string | null;
  note: string | null;
  reason: string | null;
};

function toTask(t: TaskRow): OnboardingTask {
  return {
    id: t.id,
    title: t.title,
    kind: t.kind as OnboardingTask["kind"],
    formSection: t.form_section,
    documentType: t.document_type,
    policyCode: t.policy_code,
    letterKind: t.letter_kind,
    owner: t.owner as TaskOwner,
    required: t.required,
    dueOn: t.due_on as IsoDate,
    status: t.status as TaskStatus,
    documentId: t.document_id,
    submissionId: t.submission_id,
    note: t.note,
    reason: t.reason,
  };
}

/** Progress of required tasks: done / total, and how many are overdue on `today`. */
export function progress(tasks: OnboardingTask[], today: IsoDate) {
  const required = tasks.filter((t) => t.required);
  return {
    done: required.filter((t) => isDone(t.status)).length,
    total: required.length,
    overdue: tasks.filter((t) => !isDone(t.status) && t.status !== "submitted" && compareDates(t.dueOn, today) < 0)
      .length,
    toReview: tasks.filter((t) => t.status === "submitted").length,
  };
}

/** The joiner's own view: their open case (or the latest one), its tasks, letters and the policies to read. */
export async function getMyOnboarding(companyId: string) {
  const supabase = await createClient();
  const { data: me } = await supabase.rpc("my_onboarding_employee_id", { p_company_id: companyId });
  if (!me) return null;
  const { data: cases } = await supabase
    .from("onboarding_cases")
    .select("id, status, created_at")
    .eq("employee_id", me)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(1);
  const kase = cases?.[0] ?? null;
  const [{ data: emp }, tasks, letters, policies, submissions] = await Promise.all([
    supabase.from("employees").select("join_date").eq("id", me).single(),
    kase
      ? supabase.from("onboarding_tasks").select(TASK_COLUMNS).eq("case_id", kase.id).order("sort")
      : Promise.resolve({ data: [] as TaskRow[] }),
    supabase
      .from("issued_letters")
      .select("id, kind, reference_no, issued_at, acknowledged_at, document_id")
      .eq("employee_id", me)
      .order("issued_at", { ascending: false }),
    supabase
      .from("company_policies")
      .select("id, code, title, version, body")
      .eq("company_id", companyId)
      .eq("active", true)
      .order("version"),
    supabase.from("profile_submissions").select("id, status, payload").eq("employee_id", me).eq("status", "submitted"),
  ]);
  return {
    employeeId: me as string,
    joinDate: (emp?.join_date ?? null) as IsoDate | null,
    caseId: kase?.id ?? null,
    caseStatus: (kase?.status ?? null) as "open" | "completed" | null,
    tasks: (tasks.data ?? []).map(toTask),
    letters: letters.data ?? [],
    policies: policies.data ?? [],
    pendingSubmissions: new Set((submissions.data ?? []).map((s) => s.id)),
  };
}

export interface BoardRow {
  caseId: string;
  employeeId: string;
  name: string;
  code: string;
  designation: string | null;
  joinDate: IsoDate;
  membershipStatus: string;
  done: number;
  total: number;
  overdue: number;
  toReview: number;
}

/** Admin board: every open case with progress. */
export async function getBoard(companyId: string, today: IsoDate): Promise<BoardRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("onboarding_cases")
    .select(
      `id, employee_id, employees!inner(code, designation, join_date, memberships!inner(status, profiles!inner(full_name, email))), onboarding_tasks(${TASK_COLUMNS})`,
    )
    .eq("company_id", companyId)
    .eq("status", "open");
  return (data ?? [])
    .map((c) => {
      const p = progress((c.onboarding_tasks ?? []).map(toTask), today);
      const e = c.employees;
      return {
        caseId: c.id,
        employeeId: c.employee_id,
        name: e.memberships.profiles.full_name || e.memberships.profiles.email,
        code: e.code,
        designation: e.designation,
        joinDate: e.join_date as IsoDate,
        membershipStatus: e.memberships.status,
        ...p,
      };
    })
    .sort((a, b) => compareDates(a.joinDate, b.joinDate));
}

/** Current employees (and joiners) with no appointment letter on record: the OSH Code requires one for everyone. */
export async function withoutAppointmentLetter(companyId: string) {
  const supabase = await createClient();
  const [{ data: people }, { data: letters }] = await Promise.all([
    supabase.rpc("company_directory", { p_company_id: companyId }),
    supabase.from("issued_letters").select("employee_id").eq("company_id", companyId).eq("kind", "appointment"),
  ]);
  const have = new Set((letters ?? []).map((l) => l.employee_id));
  return (people ?? [])
    .filter((p) => (p.membership_status === "active" || p.membership_status === "pre_joining") && !p.exit_date)
    .filter((p) => !have.has(p.employee_id))
    .map((p) => ({ employeeId: p.employee_id, name: p.full_name || p.email, code: p.code, joinDate: p.join_date }));
}

/** One case for the admin page: the person, the tasks, and pending submissions keyed by id. */
export async function getCase(companyId: string, caseId: string) {
  const supabase = await createClient();
  const { data: kase } = await supabase
    .from("onboarding_cases")
    .select(
      "id, status, template_name, created_at, completed_at, cancel_reason, employee_id, employees!inner(code, designation, join_date, employment_type, probation_end, memberships!inner(status, profiles!inner(full_name, email)))",
    )
    .eq("id", caseId)
    .eq("company_id", companyId)
    .maybeSingle();
  if (!kase) return null;
  const [tasks, submissions, documents] = await Promise.all([
    supabase.from("onboarding_tasks").select(TASK_COLUMNS).eq("case_id", caseId).order("sort"),
    supabase.from("profile_submissions").select("id, section, payload, status").eq("employee_id", kase.employee_id),
    supabase.from("documents").select("id, title, type, archived_at").eq("employee_id", kase.employee_id),
  ]);
  return {
    kase,
    tasks: (tasks.data ?? []).map(toTask),
    submissions: new Map((submissions.data ?? []).map((s) => [s.id, s])),
    documents: new Map((documents.data ?? []).map((d) => [d.id, d])),
  };
}
