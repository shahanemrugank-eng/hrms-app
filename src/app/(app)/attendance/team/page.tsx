import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AttendanceOff, requireAttendancePage } from "@/features/attendance/page";
import { formatMinutes } from "@/features/time/duration";
import { addDays, formatDate, formatTime, todayIn } from "@/lib/dates";

import { AttendanceTabs } from "../attendance-tabs";

export const metadata: Metadata = { title: "Daily attendance" };

export default async function DailyAttendancePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { company, supabase, enabled, isAdmin } = await requireAttendancePage("attendance.team", "/attendance/team");
  if (!enabled) return <AttendanceOff isAdmin={isAdmin} />;
  const tz = company.timezone;
  const today = todayIn(tz);
  const wanted = (await searchParams).date;
  const date = wanted && /^\d{4}-\d{2}-\d{2}$/.test(wanted) && wanted <= today ? wanted : addDays(today, -1);

  const { data: me } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  const [{ data: people }, { data: days }, { data: entries }] = await Promise.all([
    supabase.rpc("company_directory", { p_company_id: company.id }),
    supabase
      .from("attendance_days")
      .select("employee_id, status, first_in, last_out, worked_minutes")
      .eq("company_id", company.id)
      .eq("date", date),
    supabase.from("time_entries").select("employee_id, minutes").eq("company_id", company.id).eq("work_date", date),
  ]);
  const everyone = isAdmin;
  const team = (people ?? []).filter(
    (p) =>
      p.membership_status === "active" && (!p.exit_date || p.exit_date >= date) && (everyone || p.manager_id === me),
  );
  const byEmp = new Map((days ?? []).map((d) => [d.employee_id, d]));
  const logged = new Map<string, number>();
  for (const e of entries ?? []) logged.set(e.employee_id, (logged.get(e.employee_id) ?? 0) + e.minutes);

  return (
    <>
      <PageHeader
        title="Attendance"
        description={everyone ? "Everyone's attendance for a day." : "Your direct reports' attendance for a day."}
      />
      <AttendanceTabs current="team" team admin={isAdmin} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">{formatDate(date)}</h2>
        <Button asChild variant="outline" size="sm">
          <Link href={`/attendance/team?date=${addDays(date, -1)}`} aria-label="Previous day">
            ←
          </Link>
        </Button>
        {date < today ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/attendance/team?date=${addDays(date, 1)}`} aria-label="Next day">
              →
            </Link>
          </Button>
        ) : null}
      </div>
      {team.length === 0 ? (
        <EmptyState title="Nobody reports to you" />
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>In</TableHead>
                <TableHead>Out</TableHead>
                <TableHead className="text-right">At work</TableHead>
                <TableHead className="text-right">Timesheet</TableHead>
                <TableHead className="text-right" title="At work minus timesheet time">
                  Gap
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {team.map((p) => {
                const d = byEmp.get(p.employee_id);
                const log = logged.get(p.employee_id) ?? 0;
                const gap = d ? d.worked_minutes - log : null;
                return (
                  <TableRow key={p.employee_id}>
                    <TableCell className="font-medium">{p.full_name || p.email}</TableCell>
                    <TableCell>
                      {d ? (
                        <StatusBadge status={d.status} />
                      ) : (
                        <span className="text-muted-foreground">Not built yet</span>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {d?.first_in ? formatTime(new Date(d.first_in), tz) : "—"}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {d?.last_out ? formatTime(new Date(d.last_out), tz) : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatMinutes(d?.worked_minutes, "—")}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMinutes(log, "—")}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {gap ? formatMinutes(gap) : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Attendance shows presence; the timesheet shows work. The gap is for information only: neither is copied into the
        other.
      </p>
    </>
  );
}
