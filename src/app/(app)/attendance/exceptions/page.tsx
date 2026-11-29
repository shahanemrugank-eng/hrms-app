import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { AttendanceOff, requireAttendancePage } from "@/features/attendance/page";
import { addDays, formatDate, formatDateTime, formatTime, todayIn } from "@/lib/dates";

import { AttendanceTabs } from "../attendance-tabs";
import { ExceptionList, PunchRequests, Recalculate } from "./exceptions-client";

export const metadata: Metadata = { title: "Attendance exceptions" };

export default async function ExceptionsPage() {
  const { company, supabase, enabled, isAdmin, canWrite } = await requireAttendancePage(
    "attendance.manage",
    "/attendance/exceptions",
  );
  if (!enabled) return <AttendanceOff isAdmin={isAdmin} />;
  const tz = company.timezone;
  const today = todayIn(tz);
  const from = addDays(today, -31);

  const [{ data: people }, { data: days }, { data: unmapped }, { data: requests }] = await Promise.all([
    supabase.rpc("company_directory", { p_company_id: company.id }),
    supabase
      .from("attendance_days")
      .select("id, employee_id, date, status, first_in, last_out, worked_minutes")
      .eq("company_id", company.id)
      .eq("is_exception", true)
      .is("reviewed_at", null)
      .gte("date", from)
      .lt("date", today)
      .order("date", { ascending: false })
      .limit(300),
    supabase
      .from("attendance_punches")
      .select("device_pin, punched_at")
      .eq("company_id", company.id)
      .is("employee_id", null)
      .is("voided_at", null)
      .order("punched_at", { ascending: false })
      .limit(2000),
    supabase
      .from("punch_requests")
      .select("id, employee_id, punched_at, direction, reason")
      .eq("company_id", company.id)
      .eq("status", "submitted")
      .order("created_at"),
  ]);
  const names = new Map((people ?? []).map((p) => [p.employee_id, p.full_name || p.email]));

  // Punches of the exception days, to show and void.
  const empIds = [...new Set((days ?? []).map((d) => d.employee_id))];
  const { data: punches } = empIds.length
    ? await supabase
        .from("attendance_punches")
        .select("id, employee_id, punched_at, direction, source, voided_at")
        .in("employee_id", empIds)
        .gte("punched_at", `${addDays(from, -1)}T00:00:00Z`)
        .order("punched_at")
        .limit(5000)
    : { data: [] };

  const pins = new Map<string, { count: number; last: string }>();
  for (const p of unmapped ?? []) {
    const k = p.device_pin ?? "";
    const cur = pins.get(k);
    pins.set(k, { count: (cur?.count ?? 0) + 1, last: cur?.last ?? p.punched_at });
  }

  return (
    <>
      <PageHeader
        title="Attendance"
        description="Days that need a look before payroll. Nothing here is an absence until you confirm one."
        actions={canWrite ? <Recalculate companyId={company.id} from={from} to={today} /> : undefined}
      />
      <AttendanceTabs current="exceptions" team admin />
      <div className="grid gap-8">
        {pins.size ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Unknown pins</h2>
            <p className="text-sm text-muted-foreground">
              Punches from pins that are not mapped to anyone. They are kept; map the pin and their days are worked out.
            </p>
            <ul className="max-w-2xl divide-y rounded-md border text-sm">
              {[...pins].map(([pin, v]) => (
                <li key={pin} className="flex flex-wrap items-center gap-3 p-3">
                  <span className="font-mono font-medium">{pin}</span>
                  <span className="text-muted-foreground">
                    {v.count} punch{v.count === 1 ? "" : "es"} · last {formatDateTime(new Date(v.last), tz)}
                  </span>
                  {canWrite ? (
                    <Button asChild size="sm" variant="outline" className="ml-auto">
                      <Link href={`/attendance/devices?pin=${encodeURIComponent(pin)}#map`}>Map to a person</Link>
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {requests?.length ? (
          <PunchRequests
            companyId={company.id}
            canWrite={canWrite}
            rows={requests.map((r) => ({
              id: r.id,
              name: names.get(r.employee_id) ?? "—",
              when: formatDateTime(new Date(r.punched_at), tz),
              direction: r.direction,
              reason: r.reason,
            }))}
          />
        ) : null}

        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Days to review (last 31 days)</h2>
          {!days?.length ? (
            <EmptyState
              title="Nothing to review"
              description="Missing punches, no punches and short days appear here."
            />
          ) : (
            <ExceptionList
              companyId={company.id}
              canWrite={canWrite}
              rows={days.map((d) => ({
                id: d.id,
                employeeId: d.employee_id,
                name: names.get(d.employee_id) ?? "—",
                date: d.date,
                dateLabel: formatDate(d.date),
                status: d.status,
                firstIn: d.first_in ? formatTime(new Date(d.first_in), tz) : null,
                lastOut: d.last_out ? formatTime(new Date(d.last_out), tz) : null,
                worked: d.worked_minutes,
                punches: (punches ?? [])
                  .filter(
                    (p) =>
                      p.employee_id === d.employee_id &&
                      new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(p.punched_at)) === d.date,
                  )
                  .map((p) => ({
                    id: p.id,
                    label: `${formatTime(new Date(p.punched_at), tz)}${p.direction !== "unknown" ? ` ${p.direction}` : ""}${p.source === "manual" ? " (added)" : ""}`,
                    voided: !!p.voided_at,
                  })),
              }))}
            />
          )}
        </section>
      </div>
    </>
  );
}
