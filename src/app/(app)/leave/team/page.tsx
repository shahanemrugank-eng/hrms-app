import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { requireCompanyPage } from "@/lib/auth/session";
import { addDays, dayOfWeek, eachDay, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

import { LeaveTabs } from "../leave-tabs";

export const metadata: Metadata = { title: "Team calendar" };

function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = `${y}-${String(m).padStart(2, "0")}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { first, last: addDays(next, -1), prev: addDays(first, -1).slice(0, 7), next: next.slice(0, 7) };
}

export default async function TeamCalendarPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { company } = await requireCompanyPage("leave.apply", "/leave/team");
  const wanted = (await searchParams).month;
  const month = wanted && /^\d{4}-(0[1-9]|1[0-2])$/.test(wanted) ? wanted : todayIn(company.timezone).slice(0, 7);
  const { first, last, prev, next } = monthBounds(month);
  const supabase = await createClient();
  const { data } = await supabase.rpc("team_leave", { p_company: company.id, p_from: first, p_to: last });

  const days = eachDay(first, last);
  const people = new Map<string, { name: string; days: Map<string, { fraction: number; status: string }> }>();
  for (const r of data ?? []) {
    const p = people.get(r.employee_id) ?? { name: r.full_name, days: new Map() };
    p.days.set(r.day, { fraction: Number(r.fraction), status: r.status });
    people.set(r.employee_id, p);
  }
  const title = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${first}T00:00:00Z`),
  );

  return (
    <>
      <PageHeader
        title="Leave"
        description="Who is off. Leave types and reasons are private."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href={`/leave/team?month=${prev}`}>←</Link>
            </Button>
            <span className="self-center text-sm font-medium">{title}</span>
            <Button asChild variant="outline" size="sm">
              <Link href={`/leave/team?month=${next}`}>→</Link>
            </Button>
          </>
        }
      />
      <LeaveTabs current="team" />
      {people.size === 0 ? (
        <EmptyState title={`Nobody on your team is off in ${title}`} />
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full border-collapse text-xs">
            <caption className="sr-only">Leave in {title}</caption>
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 bg-background p-2 text-left font-medium">
                  Person
                </th>
                {days.map((d) => (
                  <th
                    key={d}
                    scope="col"
                    className={cn(
                      "w-7 p-1 text-center font-normal",
                      [0, 6].includes(dayOfWeek(d)) && "text-muted-foreground",
                    )}
                  >
                    {Number(d.slice(8))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...people.entries()].map(([id, p]) => (
                <tr key={id} className="border-t">
                  <th scope="row" className="sticky left-0 bg-background p-2 text-left font-medium whitespace-nowrap">
                    {p.name}
                  </th>
                  {days.map((d) => {
                    const off = p.days.get(d);
                    return (
                      <td key={d} className="p-0.5">
                        {off ? (
                          <span
                            title={`${off.fraction === 0.5 ? "Half day" : "Off"}${off.status === "submitted" ? " (pending)" : ""}`}
                            className={cn(
                              "block h-5 rounded-sm",
                              off.status === "approved"
                                ? "bg-primary"
                                : "border border-dashed border-primary bg-primary/20",
                              off.fraction === 0.5 && "h-2.5",
                            )}
                          >
                            <span className="sr-only">
                              {p.name} {off.fraction === 0.5 ? "half day" : "off"} on {d}
                              {off.status === "submitted" ? ", pending" : ""}
                            </span>
                          </span>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="inline-block size-3 rounded-sm bg-primary" /> Approved
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block size-3 rounded-sm border border-dashed border-primary bg-primary/20" /> Pending
        </span>
        <span>Short bar = half day</span>
      </p>
    </>
  );
}
