import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getBoard, withoutAppointmentLetter, type BoardRow } from "@/features/onboarding/queries";
import { requireCompanyPage } from "@/lib/auth/session";
import { addDays, compareDates, formatDate, todayIn } from "@/lib/dates";

import { SendInvitationButton } from "./board-actions";

export const metadata: Metadata = { title: "Onboarding" };

export default async function OnboardingBoard() {
  const { company } = await requireCompanyPage("onboarding.manage", "/onboarding");
  const today = todayIn(company.timezone);
  const [rows, noLetter] = await Promise.all([getBoard(company.id, today), withoutAppointmentLetter(company.id)]);
  const soon = addDays(today, 14);
  const readOnly = company.supportMode;

  const toReview = rows.filter((r) => r.toReview > 0);
  const joiningSoon = rows.filter((r) => compareDates(r.joinDate, today) >= 0 && compareDates(r.joinDate, soon) <= 0);

  return (
    <>
      <PageHeader
        title="Onboarding"
        description="New joiners' checklists. Cases start automatically when someone is added with a recent or future join date; start one by hand from a person's profile."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Open" value={rows.length} />
        <Stat label="Waiting for your review" value={toReview.length} />
        <Stat label="Joining in the next 14 days" value={joiningSoon.length} />
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No onboarding in progress" description="Add a person with a join date to start one." />
      ) : (
        <BoardTable rows={rows} companyId={company.id} readOnly={readOnly} today={today} />
      )}

      <Card className="mt-8">
        <CardHeader>
          <CardTitle>Without an appointment letter</CardTitle>
          <CardDescription>
            The OSH Code requires an appointment letter for every employee. {noLetter.length} current
            {noLetter.length === 1 ? " person has" : " people have"} none recorded here (letters issued outside the app
            are not counted: upload them as documents).
          </CardDescription>
        </CardHeader>
        {noLetter.length ? (
          <CardContent>
            <ul className="grid gap-1 text-sm">
              {noLetter.slice(0, 50).map((p) => (
                <li key={p.employeeId}>
                  <Link className="underline-offset-4 hover:underline" href={`/people/${p.employeeId}`}>
                    {p.name}
                  </Link>{" "}
                  <span className="text-muted-foreground">
                    {p.code} · joined {formatDate(p.joinDate)}
                  </span>
                </li>
              ))}
            </ul>
            {noLetter.length > 50 ? (
              <p className="mt-2 text-sm text-muted-foreground">and {noLetter.length - 50} more.</p>
            ) : null}
          </CardContent>
        ) : null}
      </Card>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardContent className="grid gap-1 pt-6">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
      </CardContent>
    </Card>
  );
}

function BoardTable({
  rows,
  companyId,
  readOnly,
  today,
}: {
  rows: BoardRow[];
  companyId: string;
  readOnly: boolean;
  today: string;
}) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Person</TableHead>
            <TableHead>Joins</TableHead>
            <TableHead>Account</TableHead>
            <TableHead>Required done</TableHead>
            <TableHead>To review</TableHead>
            <TableHead>Overdue</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.caseId}>
              <TableCell>
                <Link className="font-medium underline-offset-4 hover:underline" href={`/onboarding/${r.caseId}`}>
                  {r.name}
                </Link>
                <div className="text-xs text-muted-foreground">
                  {[r.code, r.designation].filter(Boolean).join(" · ")}
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {formatDate(r.joinDate)}
                {r.joinDate > today ? <div className="text-xs text-muted-foreground">upcoming</div> : null}
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={r.membershipStatus} />
                  {r.membershipStatus === "invited" && !readOnly ? (
                    <SendInvitationButton companyId={companyId} employeeId={r.employeeId} />
                  ) : null}
                </div>
              </TableCell>
              <TableCell className="tabular-nums">
                {r.done} / {r.total}
              </TableCell>
              <TableCell className="tabular-nums">{r.toReview || "—"}</TableCell>
              <TableCell className={r.overdue ? "font-medium text-destructive tabular-nums" : "tabular-nums"}>
                {r.overdue || "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
