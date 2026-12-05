import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { monthLabel, monthRange, shiftMonth } from "@/features/attendance/month";
import { AttendanceOff, requireAttendancePage } from "@/features/attendance/page";
import { eachDay, todayIn } from "@/lib/dates";
import { cn } from "@/lib/utils";

import { AttendanceTabs } from "../attendance-tabs";
import { ExportRegister } from "./register-client";

export const metadata: Metadata = { title: "Attendance register" };

const CODE: Record<string, { code: string; className: string }> = {
  present: { code: "P", className: "text-emerald-700 dark:text-emerald-400" },
  half_day: { code: "½", className: "text-amber-700 dark:text-amber-400" },
  short: { code: "S", className: "text-amber-700 dark:text-amber-400" },
  missing_punch: { code: "M", className: "text-destructive font-semibold" },
  no_punch: { code: "–", className: "text-destructive font-semibold" },
  leave: { code: "L", className: "text-sky-700 dark:text-sky-400" },
  holiday: { code: "H", className: "text-muted-foreground" },
  weekly_off: { code: "W", className: "text-muted-foreground" },
};

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { company, supabase, enabled, isAdmin } = await requireAttendancePage(
    "attendance.manage",
    "/attendance/register",
  );
  if (!enabled) return <AttendanceOff isAdmin={isAdmin} />;
  const today = todayIn(company.timezone);
  const { month, from, to } = monthRange((await searchParams).month, today);
  const [{ data: people }, { data: days }] = await Promise.all([
    supabase.rpc("company_directory", { p_company_id: company.id }),
    supabase
      .from("attendance_days")
      .select("employee_id, date, status, reviewed_at")
      .eq("company_id", company.id)
      .gte("date", from)
      .lte("date", to)
      .limit(20000),
  ]);
  const dates = eachDay(from, to);
  const cell = new Map((days ?? []).map((d) => [`${d.employee_id}|${d.date}`, d]));
  const rows = (people ?? []).filter((p) => p.join_date <= to && (!p.exit_date || p.exit_date >= from));

  return (
    <>
      <PageHeader
        title="Attendance"
        description="Monthly register. Exceptions (M, –, S, ½) need a review; reviewed days are shown faded."
        actions={<ExportRegister companyId={company.id} month={month} timezone={company.timezone} />}
      />
      <AttendanceTabs current="register" team admin />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">{monthLabel(month)}</h2>
        <Button asChild variant="outline" size="sm">
          <Link href={`/attendance/register?month=${shiftMonth(month, -1)}`} aria-label="Previous month">
            ←
          </Link>
        </Button>
        {month < today.slice(0, 7) ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/attendance/register?month=${shiftMonth(month, 1)}`} aria-label="Next month">
              →
            </Link>
          </Button>
        ) : null}
      </div>
      {!rows.length ? (
        <EmptyState title="Nobody to show" />
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="sticky left-0 bg-muted/40 p-2 text-left font-medium">Person</th>
                {dates.map((d) => (
                  <th key={d} className="w-7 p-1 text-center font-normal tabular-nums">
                    {Number(d.slice(8))}
                  </th>
                ))}
                <th className="p-2 text-right font-medium">P</th>
                <th className="p-2 text-right font-medium">Review</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                let present = 0;
                let open = 0;
                return (
                  <tr key={p.employee_id} className="border-b last:border-0">
                    <td className="sticky left-0 whitespace-nowrap bg-background p-2 font-medium">
                      {p.full_name || p.email}
                    </td>
                    {dates.map((d) => {
                      const day = cell.get(`${p.employee_id}|${d}`);
                      const c = day ? CODE[day.status] : undefined;
                      if (day?.status === "present") present++;
                      if (
                        day &&
                        ["missing_punch", "no_punch", "short", "half_day"].includes(day.status) &&
                        !day.reviewed_at
                      )
                        open++;
                      return (
                        <td
                          key={d}
                          className={cn("p-1 text-center", c?.className, day?.reviewed_at && "opacity-50")}
                          title={
                            day ? `${d}: ${day.status.replace(/_/g, " ")}${day.reviewed_at ? " (reviewed)" : ""}` : d
                          }
                        >
                          {c?.code ?? ""}
                        </td>
                      );
                    })}
                    <td className="p-2 text-right tabular-nums">{present}</td>
                    <td className={cn("p-2 text-right tabular-nums", open && "font-semibold text-destructive")}>
                      {open}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        P present · ½ half day · S short · M missing punch · – no punch · L leave · H holiday · W weekly off
      </p>
    </>
  );
}
