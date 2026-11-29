import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge, statusLabel } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { monthLabel, monthRange, shiftMonth } from "@/features/attendance/month";
import { AttendanceOff, requireAttendancePage } from "@/features/attendance/page";
import { formatMinutes } from "@/features/time/duration";
import { canView } from "@/lib/auth/session";
import { addDays, formatDate, formatDateTime, formatTime, todayIn } from "@/lib/dates";

import { AttendanceTabs } from "./attendance-tabs";
import { RequestPunch } from "./request-punch";

export const metadata: Metadata = { title: "My attendance" };

export default async function MyAttendancePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { company, supabase, enabled, isAdmin } = await requireAttendancePage("attendance.view", "/attendance");
  if (!enabled) return <AttendanceOff isAdmin={isAdmin} />;
  const tz = company.timezone;
  const today = todayIn(tz);
  const { month, from, to } = monthRange((await searchParams).month, today);

  const { data: me } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  const [{ data: days }, { data: punches }, { data: entries }, { data: requests }] = me
    ? await Promise.all([
        supabase
          .from("attendance_days")
          .select("date, status, first_in, last_out, worked_minutes, reviewed_at, review_note")
          .eq("employee_id", me)
          .gte("date", from)
          .lte("date", to)
          .order("date", { ascending: false }),
        supabase
          .from("attendance_punches")
          .select("id, punched_at, direction, source, voided_at")
          .eq("employee_id", me)
          // A day either side: the month's edges in the company time zone are not UTC midnight.
          .gte("punched_at", `${addDays(from, -1)}T00:00:00Z`)
          .lte("punched_at", `${addDays(to, 1)}T23:59:59Z`)
          .order("punched_at"),
        supabase
          .from("time_entries")
          .select("work_date, minutes")
          .eq("employee_id", me)
          .gte("work_date", from)
          .lte("work_date", to),
        supabase
          .from("punch_requests")
          .select("id, punched_at, direction, reason, status, decision_note")
          .eq("employee_id", me)
          .order("created_at", { ascending: false })
          .limit(10),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];

  const logged = new Map<string, number>();
  for (const e of entries ?? []) logged.set(e.work_date, (logged.get(e.work_date) ?? 0) + e.minutes);
  const punchesByDay = new Map<string, NonNullable<typeof punches>>();
  for (const p of punches ?? []) {
    // Shown on the calendar day they happened; the day row says which attendance day counts them.
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(p.punched_at));
    punchesByDay.set(day, [...(punchesByDay.get(day) ?? []), p]);
  }

  return (
    <>
      <PageHeader
        title="Attendance"
        description="When you were in, from the attendance device. Your timesheet still records what you worked on."
      />
      <AttendanceTabs current="mine" team={canView(company, "attendance.team")} admin={isAdmin} />
      {!me ? (
        <EmptyState title="You do not have an employee record in this company" />
      ) : (
        <div className="grid gap-8">
          <section className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{monthLabel(month)}</h2>
              <Button asChild variant="outline" size="sm">
                <Link href={`/attendance?month=${shiftMonth(month, -1)}`} aria-label="Previous month">
                  ←
                </Link>
              </Button>
              {month < today.slice(0, 7) ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/attendance?month=${shiftMonth(month, 1)}`} aria-label="Next month">
                    →
                  </Link>
                </Button>
              ) : null}
            </div>
            {!days?.length ? (
              <EmptyState title="No attendance yet" description="Days appear here once the device's punches arrive." />
            ) : (
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>In</TableHead>
                      <TableHead>Out</TableHead>
                      <TableHead className="text-right">At work</TableHead>
                      <TableHead className="text-right">Timesheet</TableHead>
                      <TableHead>Punches</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {days.map((d) => (
                      <TableRow key={d.date}>
                        <TableCell className="whitespace-nowrap font-medium">{formatDate(d.date)}</TableCell>
                        <TableCell>
                          <StatusBadge status={d.status} />
                          {d.reviewed_at ? (
                            <span className="ml-2 text-xs text-muted-foreground" title={d.review_note ?? ""}>
                              reviewed
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {d.first_in ? formatTime(new Date(d.first_in), tz) : "—"}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {d.last_out ? formatTime(new Date(d.last_out), tz) : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMinutes(d.worked_minutes, "—")}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMinutes(logged.get(d.date), "—")}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {(punchesByDay.get(d.date) ?? []).map((p) => (
                            <span key={p.id} className={p.voided_at ? "mr-2 line-through" : "mr-2"}>
                              {formatTime(new Date(p.punched_at), tz)}
                              {p.direction !== "unknown" ? ` ${p.direction}` : ""}
                              {p.source === "manual" ? " (added)" : ""}
                            </span>
                          ))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              A missing or short day is never an absence by itself: an admin reviews it first.
            </p>
          </section>

          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Missed a punch?</h2>
            {company.supportMode ? null : <RequestPunch companyId={company.id} today={today} />}
            {requests?.length ? (
              <ul className="max-w-2xl divide-y rounded-md border text-sm">
                {requests.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 p-3">
                    <span className="font-medium">{formatDateTime(new Date(r.punched_at), tz)}</span>
                    <span>{statusLabel(r.direction)}</span>
                    <span className="text-muted-foreground">{r.reason}</span>
                    <Badge
                      variant={
                        r.status === "approved" ? "default" : r.status === "rejected" ? "destructive" : "secondary"
                      }
                    >
                      {r.status === "submitted" ? "Waiting" : r.status === "approved" ? "Added" : "Declined"}
                    </Badge>
                    {r.decision_note ? <span className="text-xs text-muted-foreground">{r.decision_note}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      )}
    </>
  );
}
