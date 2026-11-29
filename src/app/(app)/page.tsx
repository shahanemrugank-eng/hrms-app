import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { monthName, RUN_STATUS_LABEL } from "@/features/payroll/format";
import { formatMinutes } from "@/features/time/duration";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/capabilities";
import { addDays, formatDate, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Home" };

function Stat({
  label,
  value,
  href,
  testId,
}: {
  label: string;
  value: string | number;
  href?: string;
  testId?: string;
}) {
  const body = (
    <div className="grid gap-1" data-testid={testId}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
    </div>
  );
  return href ? (
    <Link href={href} className="rounded-md p-1 hover:bg-accent">
      {body}
    </Link>
  ) : (
    <div className="p-1">{body}</div>
  );
}

function Tile({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="text-sm">{children}</CardContent>
    </Card>
  );
}

type AdminDashboard = {
  headcount: number;
  joiners: number;
  leavers: number;
  payroll: { id: string; month: string; status: string; blockers: number | null } | null;
  old_approvals: { leave: number; timesheets: number; corrections: number; punches: number };
};

export default async function HomePage() {
  const { session, company } = await requireCompanyPage("company.read", "/");
  const supabase = await createClient();
  const today = todayIn(company.timezone);
  const isAdmin = company.role === "admin" && !company.supportMode;
  const isManager = company.role === "manager" || isAdmin;
  const greeting = session.fullName ? `Welcome, ${session.fullName.split(" ")[0]}` : "Welcome";

  const [{ data: me }, { data: membership }] = await Promise.all([
    supabase.rpc("my_employee_id", { p_company_id: company.id }),
    supabase.from("memberships").select("id").eq("company_id", company.id).eq("user_id", session.userId).maybeSingle(),
  ]);

  // Everyone: today, my tasks, leave, announcements.
  const [entries, timer, tasks, balances, news] = await Promise.all([
    me
      ? supabase.from("time_entries").select("minutes").eq("employee_id", me).eq("work_date", today)
      : Promise.resolve({ data: [] }),
    me
      ? supabase.from("timers").select("started_at").eq("employee_id", me).maybeSingle()
      : Promise.resolve({ data: null }),
    me
      ? supabase
          .from("tasks")
          .select("id, title, due_date, status, projects!inner(code)")
          .eq("assignee_id", me)
          .neq("status", "done")
          .is("archived_at", null)
          .order("due_date", { ascending: true, nullsFirst: false })
          .limit(5)
      : Promise.resolve({ data: [] }),
    me ? supabase.rpc("leave_balances", { p_company: company.id, p_employee: me }) : Promise.resolve({ data: [] }),
    supabase
      .from("announcements")
      .select("id, title, published_at")
      .eq("company_id", company.id)
      .not("published_at", "is", null)
      .order("published_at", { ascending: false })
      .limit(3),
  ]);
  const todayMinutes = (entries.data ?? []).reduce((a, e) => a + e.minutes, 0);

  // Managers (and admins): approvals waiting on me, who is off, missing timesheets, overdue tasks.
  const [leaveWaiting, sheetsWaiting, corrWaiting, off, missing, workload] = isManager
    ? await Promise.all([
        supabase
          .from("leave_requests")
          .select("id", { count: "exact", head: true })
          .eq("company_id", company.id)
          .eq("status", "submitted")
          .eq("approver_id", membership?.id ?? ""),
        supabase
          .from("timesheets")
          .select("id", { count: "exact", head: true })
          .eq("company_id", company.id)
          .eq("status", "submitted")
          .eq("approver_id", membership?.id ?? ""),
        supabase
          .from("correction_requests")
          .select("id", { count: "exact", head: true })
          .eq("company_id", company.id)
          .eq("status", "submitted")
          .eq("approver_id", membership?.id ?? ""),
        supabase.rpc("team_leave", { p_company: company.id, p_from: today, p_to: today }),
        supabase.rpc("missing_days", { p_company: company.id, p_from: addDays(today, -7), p_to: addDays(today, -1) }),
        supabase.rpc("team_workload", { p_company: company.id }),
      ])
    : [null, null, null, null, null, null];
  const waiting = (leaveWaiting?.count ?? 0) + (sheetsWaiting?.count ?? 0) + (corrWaiting?.count ?? 0);
  const offToday = (off?.data ?? []).filter((d) => d.status === "approved");
  const missingPeople = new Set((missing?.data ?? []).filter((m) => !m.absence).map((m) => m.employee_id)).size;
  const overdue = (workload?.data ?? []).filter((w) => w.overdue_tasks > 0);

  const admin = isAdmin
    ? ((await supabase.rpc("dashboard_admin", { p_company: company.id })).data as unknown as AdminDashboard | null)
    : null;

  return (
    <>
      <PageHeader
        title={greeting}
        description={
          company.supportMode
            ? `${company.name} · support view`
            : `${company.name} · ${company.role ? ROLE_LABELS[company.role] : ""}`
        }
      />
      <div className="grid gap-8">
        {admin ? (
          <section className="grid gap-3" aria-labelledby="h-company">
            <h2 id="h-company" className="text-lg font-semibold">
              Company
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              <Tile title="People">
                <div className="flex flex-wrap gap-6">
                  <Stat label="Headcount" value={admin.headcount} href="/people" testId="dash-headcount" />
                  <Stat label="Joined this month" value={admin.joiners} />
                  <Stat label="Leaving this month" value={admin.leavers} />
                </div>
              </Tile>
              <Tile title="Payroll">
                {admin.payroll ? (
                  <Link href={`/payroll/runs/${admin.payroll.id}`} className="grid gap-2 hover:underline">
                    <span>
                      {monthName(admin.payroll.month)}{" "}
                      <StatusBadge status="pending" label={RUN_STATUS_LABEL[admin.payroll.status]} />
                    </span>
                    {admin.payroll.blockers ? (
                      <span className="text-destructive">
                        {admin.payroll.blockers} blocker{admin.payroll.blockers === 1 ? "" : "s"} to clear
                      </span>
                    ) : null}
                  </Link>
                ) : (
                  <Link href="/payroll" className="hover:underline">
                    No payroll yet
                  </Link>
                )}
              </Tile>
              <Tile title="Waiting more than 3 days" description="Requests nobody has decided.">
                <ul className="grid gap-1" data-testid="dash-old-approvals">
                  <li>Leave: {admin.old_approvals.leave}</li>
                  <li>Timesheets: {admin.old_approvals.timesheets}</li>
                  <li>Time corrections: {admin.old_approvals.corrections}</li>
                  <li>Missed punches: {admin.old_approvals.punches}</li>
                </ul>
              </Tile>
            </div>
          </section>
        ) : null}

        {isManager && !company.supportMode ? (
          <section className="grid gap-3" aria-labelledby="h-team">
            <h2 id="h-team" className="text-lg font-semibold">
              {isAdmin ? "Everyone" : "Your team"}
            </h2>
            <div className="grid gap-4 md:grid-cols-4">
              <Tile title="Waiting for you">
                <Stat label="Approvals" value={waiting} href="/approvals" testId="dash-approvals" />
              </Tile>
              <Tile title="Off today">
                {offToday.length ? (
                  <ul className="grid gap-1">
                    {offToday.map((d) => (
                      <li key={d.employee_id}>
                        {d.full_name}
                        {Number(d.fraction) === 0.5 ? " (half day)" : ""}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground">Nobody</p>
                )}
              </Tile>
              <Tile title="Missing timesheets" description="Last 7 days">
                <Stat label="People with missing days" value={missingPeople} href="/time/team" />
              </Tile>
              <Tile title="Overdue tasks">
                {overdue.length ? (
                  <ul className="grid gap-1">
                    {overdue.slice(0, 5).map((w) => (
                      <li key={w.employee_id}>
                        {w.full_name}: {w.overdue_tasks}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground">None</p>
                )}
              </Tile>
            </div>
          </section>
        ) : null}

        <section className="grid gap-3" aria-labelledby="h-me">
          <h2 id="h-me" className="text-lg font-semibold">
            You
          </h2>
          <div className="grid gap-4 md:grid-cols-4">
            <Tile title="Today">
              <Stat label="Logged" value={formatMinutes(todayMinutes, "0:00")} href="/time" testId="dash-today" />
              {timer.data ? <p className="mt-2 text-muted-foreground">Timer running</p> : null}
            </Tile>
            <Tile title="My tasks">
              {tasks.data?.length ? (
                <ul className="grid gap-1">
                  {tasks.data.map((t) => (
                    <li key={t.id}>
                      <Link href={`/work/tasks/${t.id}`} className="hover:underline">
                        {t.projects.code} · {t.title}
                      </Link>
                      {t.due_date ? (
                        <span className={t.due_date < today ? " text-destructive" : " text-muted-foreground"}>
                          {" "}
                          · {formatDate(t.due_date)}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">Nothing open</p>
              )}
            </Tile>
            <Tile title="Leave balance">
              {balances.data?.length ? (
                <ul className="grid gap-1">
                  {balances.data.map((b) => (
                    <li key={b.leave_type_id} className="flex justify-between gap-2">
                      <span>{b.name}</span>
                      <span className="tabular-nums">{Number(b.available)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">No leave types</p>
              )}
            </Tile>
            <Tile title="Announcements">
              {news.data?.length ? (
                <ul className="grid gap-1">
                  {news.data.map((a) => (
                    <li key={a.id}>
                      <Link href="/announcements" className="hover:underline">
                        {a.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">None</p>
              )}
            </Tile>
          </div>
          {canView(company, "reports.view") ? (
            <p className="text-sm">
              <Link href="/reports" className="underline">
                Reports
              </Link>
            </p>
          ) : null}
        </section>
      </div>
    </>
  );
}
