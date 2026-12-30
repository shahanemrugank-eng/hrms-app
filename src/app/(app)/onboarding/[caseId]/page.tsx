import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getCase, isDone, OWNER_LABEL, progress, type OnboardingTask } from "@/features/onboarding/queries";
import { requireCompanyPage } from "@/lib/auth/session";
import { compareDates, formatDate, todayIn, type IsoDate } from "@/lib/dates";

import { OpenDocument, UploadForm } from "../../welcome/joiner-forms";
import { CaseControls, CompleteTaskButton, IssueLetterButton, ReviewControls } from "../board-actions";

export const metadata: Metadata = { title: "Onboarding case" };

const SECTION_HIDE = new Set(["pan", "bank_account", "pan_last4", "bank_account_last4"]);

/** What the joiner submitted, for the reviewer. Encrypted values are never shown; only their last 4. */
function SubmissionSummary({ payload }: { payload: Record<string, unknown> }) {
  const entries = Object.entries(payload).filter(([k]) => !SECTION_HIDE.has(k) || k.endsWith("_last4"));
  return (
    <dl className="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[max-content_1fr]">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k.replace(/_/g, " ")}</dt>
          <dd className="break-words">
            {Array.isArray(v)
              ? v.map((row, i) => (
                  <div key={i}>
                    {Object.entries(row as Record<string, unknown>)
                      .filter(([, x]) => x !== null && x !== "")
                      .map(([a, b]) => `${a.replace(/_/g, " ")}: ${String(b)}`)
                      .join(" · ")}
                  </div>
                ))
              : typeof v === "boolean"
                ? v
                  ? "yes"
                  : "no"
                : String(v ?? "—")}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default async function CasePage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const { company } = await requireCompanyPage("onboarding.manage", `/onboarding/${caseId}`);
  if (!/^[0-9a-f-]{36}$/i.test(caseId)) notFound();
  const data = await getCase(company.id, caseId);
  if (!data) notFound();
  const { kase, tasks, submissions, documents } = data;
  const today = todayIn(company.timezone);
  const p = progress(tasks, today);
  const e = kase.employees;
  const name = e.memberships.profiles.full_name || e.memberships.profiles.email;
  const open = kase.status === "open";
  const readOnly = company.supportMode || !open;
  const requiredOpen = tasks.filter((t) => t.required && !isDone(t.status));

  return (
    <>
      <PageHeader
        title={name}
        description={`${[e.code, e.designation].filter(Boolean).join(" · ")} · joins ${formatDate(e.join_date as IsoDate)} · ${kase.template_name}`}
        actions={
          readOnly ? undefined : (
            <CaseControls companyId={company.id} caseId={caseId} canComplete={requiredOpen.length === 0} />
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <StatusBadge status={kase.status} />
        <StatusBadge status={e.memberships.status} />
        <span>
          {p.done} of {p.total} required done
        </span>
        {p.toReview ? <span>{p.toReview} to review</span> : null}
        {p.overdue ? <span className="text-destructive">{p.overdue} overdue</span> : null}
        <Link className="ml-auto underline-offset-4 hover:underline" href={`/people/${kase.employee_id}`}>
          Open profile
        </Link>
      </div>
      {kase.status === "cancelled" && kase.cancel_reason ? (
        <p className="mb-4 text-sm text-muted-foreground">Cancelled: {kase.cancel_reason}</p>
      ) : null}
      {open && requiredOpen.length ? (
        <p className="mb-4 text-sm text-muted-foreground">
          Complete onboarding once every required item is verified or waived ({requiredOpen.length} left).
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead>Due</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="min-w-72">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tasks.map((t) => (
              <TaskRow
                key={t.id}
                t={t}
                today={today}
                companyId={company.id}
                employeeId={kase.employee_id}
                readOnly={readOnly}
                submission={t.submissionId ? submissions.get(t.submissionId) : undefined}
                document={t.documentId ? documents.get(t.documentId) : undefined}
              />
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

function TaskRow({
  t,
  today,
  companyId,
  employeeId,
  readOnly,
  submission,
  document,
}: {
  t: OnboardingTask;
  today: IsoDate;
  companyId: string;
  employeeId: string;
  readOnly: boolean;
  submission?: { payload: unknown; status: string };
  document?: { id: string; title: string; archived_at: string | null };
}) {
  const done = isDone(t.status);
  const overdue = !done && t.status !== "submitted" && compareDates(t.dueOn, today) < 0;
  const reviewable = t.status === "submitted";
  return (
    <TableRow>
      <TableCell>
        <div className="font-medium">{t.title}</div>
        {!t.required ? <div className="text-xs text-muted-foreground">Optional</div> : null}
        {submission && submission.status === "submitted" ? (
          <SubmissionSummary payload={submission.payload as Record<string, unknown>} />
        ) : null}
        {t.reason ? <div className="mt-1 text-xs text-muted-foreground">Reason: {t.reason}</div> : null}
        {t.note ? <div className="mt-1 text-xs text-muted-foreground">Note: {t.note}</div> : null}
      </TableCell>
      <TableCell>{OWNER_LABEL[t.owner]}</TableCell>
      <TableCell className={overdue ? "whitespace-nowrap text-destructive" : "whitespace-nowrap"}>
        {formatDate(t.dueOn)}
      </TableCell>
      <TableCell>
        <StatusBadge status={t.status} />
      </TableCell>
      <TableCell>
        <div className="flex flex-wrap items-center gap-2">
          {document ? <OpenDocument companyId={companyId} documentId={document.id} /> : null}
          {readOnly || done ? null : t.kind === "letter" && t.letterKind ? (
            <IssueLetterButton
              companyId={companyId}
              employeeId={employeeId}
              kind={t.letterKind as "appointment" | "confirmation"}
            />
          ) : t.kind === "task" ? (
            <>
              <CompleteTaskButton companyId={companyId} taskId={t.id} />
              <ReviewControls companyId={companyId} taskId={t.id} canVerify={false} isAadhaar={false} />
            </>
          ) : (
            <>
              {t.documentType && t.owner !== "joiner" ? <UploadForm companyId={companyId} taskId={t.id} /> : null}
              <ReviewControls
                companyId={companyId}
                taskId={t.id}
                canVerify={reviewable}
                isAadhaar={t.documentType === "aadhaar_masked"}
              />
            </>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
