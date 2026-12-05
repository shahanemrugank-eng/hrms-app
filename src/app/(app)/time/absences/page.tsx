import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { formatDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { TimeTabs } from "../time-tabs";

export const metadata: Metadata = { title: "My absences" };

export default async function MyAbsencesPage() {
  const { company } = await requireCompanyPage("time.log", "/time/absences");
  const supabase = await createClient();
  const { data: me } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  const { data } = me
    ? await supabase
        .from("absences")
        .select("id, date, fraction, reason, revoked_at")
        .eq("employee_id", me)
        .order("date", { ascending: false })
    : { data: [] };
  return (
    <>
      <PageHeader title="Time" description="Absences confirmed by an admin. Payroll counts them as loss of pay." />
      <TimeTabs current="absences" showTeam={canView(company, "time.team") && !company.supportMode} />
      {!data?.length ? (
        <EmptyState
          title="No absences"
          description="Only an admin can record an absence, and you are told when they do."
        />
      ) : (
        <ul className="max-w-2xl divide-y rounded-md border">
          {data.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <span className="font-medium">{formatDate(a.date)}</span>
              <span>{Number(a.fraction) === 0.5 ? "Half day" : "Full day"}</span>
              <span className="text-muted-foreground">{a.reason}</span>
              {a.revoked_at ? <Badge variant="outline">Revoked</Badge> : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
