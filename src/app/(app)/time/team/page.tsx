import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMinutes, weekStartOf } from "@/features/time/duration";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { addDays, formatDate, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { TimeTabs } from "../time-tabs";
import { MissingDays, RecentAbsences } from "./team-client";

export const metadata: Metadata = { title: "Team time" };

export default async function TeamTimePage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const { company } = await requireCompanyPage("time.team", "/time/team");
  const supabase = await createClient();
  const today = todayIn(company.timezone);
  const wanted = (await searchParams).week;
  const thisWeek = weekStartOf(today);
  const week =
    wanted && /^\d{4}-\d{2}-\d{2}$/.test(wanted) && weekStartOf(wanted) <= thisWeek ? weekStartOf(wanted) : thisWeek;
  const isAdmin = canView(company, "time.absences") && !company.supportMode;

  const { data: me } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  const [{ data: people }, { data: sheets }, { data: entries }, { data: missing }, { data: absences }] =
    await Promise.all([
      supabase.rpc("company_directory", { p_company_id: company.id }),
      supabase.from("timesheets").select("employee_id, status").eq("company_id", company.id).eq("week_start", week),
      supabase
        .from("time_entries")
        .select("employee_id, minutes")
        .eq("company_id", company.id)
        .gte("work_date", week)
        .lte("work_date", addDays(week, 6)),
      supabase.rpc("missing_days", { p_company: company.id, p_from: addDays(today, -14), p_to: addDays(today, -1) }),
      supabase
        .from("absences")
        .select("id, employee_id, date, fraction, reason, revoked_at")
        .eq("company_id", company.id)
        .gte("date", addDays(today, -60))
        .order("date", { ascending: false }),
    ]);
  const team = (people ?? []).filter(
    (p) =>
      p.membership_status === "active" &&
      !p.exit_date &&
      (company.role === "admin" || company.supportMode || p.manager_id === me),
  );
  const status = new Map((sheets ?? []).map((s) => [s.employee_id, s.status]));
  const logged = new Map<string, number>();
  for (const e of entries ?? []) logged.set(e.employee_id, (logged.get(e.employee_id) ?? 0) + e.minutes);
  const names = new Map((people ?? []).map((p) => [p.employee_id, p.full_name || p.email]));

  return (
    <>
      <PageHeader
        title="Time"
        description={company.role === "admin" ? "Everyone's time." : "Your direct reports' time."}
      />
      <TimeTabs current="team" showTeam />
      <div className="grid gap-8">
        <section className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Week of {formatDate(week)}</h2>
            <Button asChild variant="outline" size="sm">
              <Link href={`/time/team?week=${addDays(week, -7)}`}>←</Link>
            </Button>
            {week < thisWeek ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/time/team?week=${addDays(week, 7)}`}>→</Link>
              </Button>
            ) : null}
          </div>
          {team.length === 0 ? (
            <EmptyState title="Nobody reports to you" />
          ) : (
            <div className="max-w-2xl rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Person</TableHead>
                    <TableHead className="text-right">Logged</TableHead>
                    <TableHead>Timesheet</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {team.map((p) => {
                    const s = status.get(p.employee_id) ?? "not started";
                    return (
                      <TableRow key={p.employee_id}>
                        <TableCell className="font-medium">{p.full_name || p.email}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMinutes(logged.get(p.employee_id) ?? 0, "0:00")}
                        </TableCell>
                        <TableCell>
                          <StatusBadge
                            status={s === "returned" ? "rejected" : s === "not started" ? "inactive" : s}
                            label={s[0]!.toUpperCase() + s.slice(1)}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </section>

        <MissingDays
          companyId={company.id}
          canConfirm={isAdmin}
          rows={(missing ?? [])
            .filter((m) => !m.absence)
            .map((m) => ({ employeeId: m.employee_id, name: m.full_name, day: m.day, expected: m.expected }))}
        />

        <RecentAbsences
          companyId={company.id}
          canRevoke={isAdmin}
          rows={(absences ?? []).map((a) => ({
            ...a,
            fraction: Number(a.fraction),
            name: names.get(a.employee_id) ?? "—",
          }))}
        />
      </div>
    </>
  );
}
