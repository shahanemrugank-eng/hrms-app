import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMyOnboarding, isDone, type OnboardingTask } from "@/features/onboarding/queries";
import { requireCompanyPage } from "@/lib/auth/session";
import { compareDates, diffDays, formatDate, todayIn, type IsoDate } from "@/lib/dates";

import { AcknowledgeButton, AcknowledgeLetterButton, OpenDocument, SectionForm, UploadForm } from "./joiner-forms";

export const metadata: Metadata = { title: "Welcome" };

const STATUS_LABEL: Record<string, string> = {
  pending: "To do",
  submitted: "With HR for review",
  verified: "Done",
  rejected: "Please look again",
  waived: "Not needed",
};

export default async function WelcomePage() {
  const { session, company } = await requireCompanyPage("onboarding.self", "/welcome");
  const today = todayIn(company.timezone);
  const mine = await getMyOnboarding(company.id);
  const firstName = session.fullName.split(" ")[0] || "there";

  if (!mine || !mine.caseId) {
    return (
      <>
        <PageHeader title={`Welcome, ${firstName}`} />
        <EmptyState
          title="Nothing to do here"
          description="There is no onboarding checklist for you. If you expected one, contact HR."
        />
      </>
    );
  }

  const mineToDo = mine.tasks.filter((t) => t.owner === "joiner");
  const others = mine.tasks.filter((t) => t.owner !== "joiner");
  const open = mineToDo.filter((t) => !isDone(t.status));
  const daysToJoin = mine.joinDate ? diffDays(mine.joinDate, today) : null;
  const groups: [string, OnboardingTask[]][] = [
    ["Before you join", open.filter((t) => mine.joinDate && compareDates(t.dueOn, mine.joinDate) < 0)],
    ["In your first weeks", open.filter((t) => !mine.joinDate || compareDates(t.dueOn, mine.joinDate) >= 0)],
  ];
  const done = mineToDo.filter((t) => isDone(t.status));
  const policies = new Map(mine.policies.map((p) => [p.code, p]));

  return (
    <>
      <PageHeader
        title={`Welcome to ${company.name}, ${firstName}`}
        description={
          company.preJoining && daysToJoin !== null && mine.joinDate
            ? `You join on ${formatDate(mine.joinDate)}${daysToJoin > 0 ? ` (in ${daysToJoin} day${daysToJoin === 1 ? "" : "s"})` : ""}. Until then, this checklist is all you'll see here.`
            : "Finish the items below. HR reviews each one."
        }
      />

      <div className="mb-6 text-sm text-muted-foreground" data-testid="welcome-progress">
        {done.length} of {mineToDo.length} done
        {others.length
          ? ` · HR, IT and your manager have ${others.filter((t) => !isDone(t.status)).length} things to prepare`
          : ""}
      </div>

      {open.length === 0 ? (
        <EmptyState
          title="You're all done"
          description={mine.caseStatus === "completed" ? "Your onboarding is complete." : "HR will finish the rest."}
        />
      ) : null}

      <div className="grid max-w-3xl gap-8">
        {groups.map(([title, tasks]) =>
          tasks.length ? (
            <section key={title} className="grid gap-4" aria-label={title}>
              <h2 className="text-lg font-semibold">{title}</h2>
              {tasks.map((t) => (
                <TaskCard
                  key={t.id}
                  task={t}
                  companyId={company.id}
                  today={today}
                  policy={t.policyCode ? policies.get(t.policyCode) : undefined}
                  letter={t.letterKind ? mine.letters.find((l) => l.kind === t.letterKind) : undefined}
                  formSaved={!!t.submissionId && mine.pendingSubmissions.has(t.submissionId)}
                />
              ))}
            </section>
          ) : null,
        )}

        {mine.letters.length ? (
          <section className="grid gap-3" aria-label="Your letters">
            <h2 className="text-lg font-semibold">Your letters</h2>
            {mine.letters.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm">
                <span className="font-medium capitalize">{l.kind} letter</span>
                <span className="text-muted-foreground">{l.reference_no}</span>
                {l.acknowledged_at ? <StatusBadge status="verified" label="Acknowledged" /> : null}
                <span className="ml-auto">
                  <OpenDocument companyId={company.id} documentId={l.document_id} label="Open PDF" />
                </span>
              </div>
            ))}
          </section>
        ) : null}

        {done.length ? (
          <section className="grid gap-2" aria-label="Done">
            <h2 className="text-lg font-semibold">Done</h2>
            <ul className="grid gap-1 text-sm">
              {done.map((t) => (
                <li key={t.id} className="flex items-center gap-2">
                  <StatusBadge status={t.status} label={STATUS_LABEL[t.status]} /> {t.title}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </>
  );
}

function TaskCard({
  task: t,
  companyId,
  today,
  policy,
  letter,
  formSaved,
}: {
  formSaved: boolean;
  task: OnboardingTask;
  companyId: string;
  today: IsoDate;
  policy?: { id: string; title: string; version: number; body: string };
  letter?: { id: string; document_id: string; acknowledged_at: string | null };
}) {
  const overdue = t.status === "pending" && compareDates(t.dueOn, today) < 0;
  const editable = t.status === "pending" || t.status === "rejected" || t.status === "submitted";
  return (
    <Card data-testid={`task-${t.title}`}>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">{t.title}</CardTitle>
          <StatusBadge status={t.status} label={STATUS_LABEL[t.status]} />
          {!t.required ? <span className="text-xs text-muted-foreground">Optional</span> : null}
        </div>
        <CardDescription className={overdue ? "text-destructive" : undefined}>
          Due {formatDate(t.dueOn)}
          {overdue ? " (overdue)" : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {t.status === "rejected" && t.reason ? (
          <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            HR asked you to look again: {t.reason}
          </p>
        ) : null}

        {t.kind === "acknowledgement" && t.policyCode ? (
          policy ? (
            <>
              <details className="rounded-md border p-3 text-sm">
                <summary className="cursor-pointer font-medium">
                  Read: {policy.title} (version {policy.version})
                </summary>
                <div className="mt-3 whitespace-pre-wrap text-muted-foreground">{policy.body}</div>
              </details>
              <div>
                <AcknowledgeButton companyId={companyId} taskId={t.id} label="I have read and accept this" />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">HR has not published this yet. Check back soon.</p>
          )
        ) : null}

        {t.kind === "acknowledgement" && t.letterKind ? (
          letter ? (
            <div className="flex flex-wrap gap-2">
              <OpenDocument companyId={companyId} documentId={letter.document_id} label="Read the letter" />
              <AcknowledgeLetterButton companyId={companyId} letterId={letter.id} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">HR will issue your letter. You&apos;ll get a notification.</p>
          )
        ) : null}

        {editable && t.formSection ? (
          <>
            {formSaved ? (
              <p className="text-sm text-muted-foreground">
                {t.status === "submitted"
                  ? "Saved. You can change it until HR reviews it."
                  : "Details saved. Now upload the file below."}
              </p>
            ) : null}
            <SectionForm companyId={companyId} taskId={t.id} section={t.formSection} />
          </>
        ) : null}

        {editable && t.documentType ? (
          <div className="grid gap-2">
            {t.documentId ? (
              <div className="flex items-center gap-2 text-sm">
                File uploaded. <OpenDocument companyId={companyId} documentId={t.documentId} />
              </div>
            ) : null}
            <UploadForm
              companyId={companyId}
              taskId={t.id}
              hint={
                t.documentType === "aadhaar_masked"
                  ? "Only a MASKED Aadhaar (first 8 digits hidden). A full copy will be sent back."
                  : t.documentId
                    ? "Uploading again replaces the file."
                    : undefined
              }
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
