import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { PersonAvatar } from "@/components/shared/person-avatar";
import { StatusBadge } from "@/components/shared/status-badge";
import { EMPLOYMENT_TYPE_LABELS } from "@/features/onboarding/letters";
import { getDirectory } from "@/features/people/queries";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { formatDate, formatDateTime, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

import { ExportPersonData } from "./export-data";
import { StartOnboardingButton } from "../../onboarding/board-actions";
import { DocumentList, DocumentUpload, JobForm, PhotoForm, PrivateForm, TermsForm } from "./profile-forms";

export const metadata: Metadata = { title: "Profile" };

const TABS = [
  { id: "job", label: "Job" },
  { id: "private", label: "Private" },
  { id: "documents", label: "Documents" },
] as const;

export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab: wantedTab } = await searchParams;
  const { company } = await requireCompanyPage("people.read", `/people/${id}`);
  const today = todayIn(company.timezone);
  const people = await getDirectory(company.id, today);
  const person = people.find((p) => p.employeeId === id);
  if (!person) notFound();

  const supabase = await createClient();
  const { data: mine } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  const isSelf = mine === id;
  const isAdmin = canView(company, "people.private") && !company.supportMode;
  const canSeePrivate = isSelf || isAdmin; // the database enforces the same rule
  const current = canSeePrivate ? (TABS.find((t) => t.id === wantedTab)?.id ?? "job") : "job";

  const [privateRow, docs, departments, weeks, terms, openCase] = await Promise.all([
    canSeePrivate && current === "private"
      ? supabase.from("employee_private").select("*").eq("employee_id", id).maybeSingle()
      : Promise.resolve({ data: null }),
    canSeePrivate && current === "documents"
      ? supabase
          .from("documents")
          .select("id, type, title, created_at, archived_at")
          .eq("employee_id", id)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: null }),
    isAdmin
      ? supabase.from("departments").select("id, name").eq("company_id", company.id).order("name")
      : Promise.resolve({ data: null }),
    isAdmin
      ? supabase.from("work_weeks").select("id, name, is_default").eq("company_id", company.id).order("name")
      : Promise.resolve({ data: null }),
    supabase
      .from("employees")
      .select("employment_type, probation_end, contract_end, notice_days, grade, skill_category")
      .eq("id", id)
      .maybeSingle(),
    isAdmin
      ? supabase.from("onboarding_cases").select("id").eq("employee_id", id).eq("status", "open").maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <PersonAvatar name={person.name} src={person.photoUrl} size="lg" />
        <div className="min-w-0 flex-1">
          <PageHeader
            title={person.name}
            description={[person.designation, person.department, person.code].filter(Boolean).join(" · ")}
          />
        </div>
        <StatusBadge status={person.status} />
        {isAdmin ? (
          openCase.data ? (
            <Link className="text-sm underline-offset-4 hover:underline" href={`/onboarding/${openCase.data.id}`}>
              Onboarding in progress
            </Link>
          ) : (
            <StartOnboardingButton companyId={company.id} employeeId={id} />
          )
        ) : null}
        {isAdmin ? <ExportPersonData companyId={company.id} employeeId={id} /> : null}
      </div>

      {canSeePrivate ? (
        <nav aria-label="Profile sections" className="mb-6 flex gap-1 border-b">
          {TABS.map((t) => (
            <Link
              key={t.id}
              href={`/people/${id}?tab=${t.id}`}
              aria-current={current === t.id ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm font-medium text-muted-foreground",
                current === t.id ? "border-primary text-foreground" : "border-transparent hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
      ) : null}

      {current === "job" ? (
        <div className="grid max-w-2xl gap-8">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Item label="Email" value={person.email} />
            <Item label="Manager" value={person.managerName} />
            <Item label="Joined" value={formatDate(person.joinDate)} />
            <Item label="Leaving date" value={person.exitDate ? formatDate(person.exitDate) : null} />
            <Item label="Work state" value={person.workState} />
            <Item
              label="Employment"
              value={
                terms.data ? (EMPLOYMENT_TYPE_LABELS[terms.data.employment_type] ?? terms.data.employment_type) : null
              }
            />
            {terms.data?.probation_end ? (
              <Item label="Probation ends" value={formatDate(terms.data.probation_end)} />
            ) : null}
            {terms.data?.contract_end ? (
              <Item label="Contract ends" value={formatDate(terms.data.contract_end)} />
            ) : null}
          </dl>
          {isSelf || isAdmin ? <PhotoForm companyId={company.id} employeeId={id} /> : null}
          {isAdmin ? (
            <JobForm
              companyId={company.id}
              person={person}
              departments={departments.data ?? []}
              workWeeks={weeks.data ?? []}
              people={people.filter((p) => p.employeeId !== id && p.status !== "exited" && p.status !== "inactive")}
            />
          ) : null}
          {isAdmin && terms.data ? <TermsForm companyId={company.id} employeeId={id} terms={terms.data} /> : null}
        </div>
      ) : null}

      {current === "private" ? (
        <div className="grid max-w-2xl gap-6">
          {privateRow.data ? (
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <Item
                label="Date of birth"
                value={privateRow.data.date_of_birth ? formatDate(privateRow.data.date_of_birth) : null}
              />
              <Item label="PAN" value={privateRow.data.pan_last4 ? `•••••• ${privateRow.data.pan_last4}` : null} />
              <Item
                label="Bank account"
                value={privateRow.data.bank_account_last4 ? `•••• ${privateRow.data.bank_account_last4}` : null}
              />
              <Item label="IFSC" value={privateRow.data.ifsc} />
              <Item label="UAN" value={privateRow.data.uan} />
              <Item label="ESI number" value={privateRow.data.esi_number} />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">No private details recorded yet.</p>
          )}
          {isAdmin ? (
            <PrivateForm
              companyId={company.id}
              employeeId={id}
              values={{
                date_of_birth: privateRow.data?.date_of_birth ?? "",
                ifsc: privateRow.data?.ifsc ?? "",
                uan: privateRow.data?.uan ?? "",
                esi_number: privateRow.data?.esi_number ?? "",
                hasPan: !!privateRow.data?.pan_last4,
                hasBank: !!privateRow.data?.bank_account_last4,
              }}
            />
          ) : (
            <p className="text-sm text-muted-foreground">To change these details, contact your administrator.</p>
          )}
        </div>
      ) : null}

      {current === "documents" ? (
        <div className="grid max-w-2xl gap-6">
          <DocumentList
            companyId={company.id}
            canArchive={isAdmin}
            docs={(docs.data ?? []).map((d) => ({
              ...d,
              uploaded: formatDateTime(new Date(d.created_at), company.timezone),
            }))}
          />
          {isAdmin ? <DocumentUpload companyId={company.id} employeeId={id} /> : null}
        </div>
      ) : null}
    </>
  );
}

function Item({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value || "—"}</dd>
    </div>
  );
}
