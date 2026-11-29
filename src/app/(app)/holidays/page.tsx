import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { HolidayList } from "./holidays-client";

export const metadata: Metadata = { title: "Holidays" };

export default async function HolidaysPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const { company } = await requireCompanyPage("calendar.read", "/holidays");
  const thisYear = Number(todayIn(company.timezone).slice(0, 4));
  const wanted = Number((await searchParams).year);
  const year = Number.isInteger(wanted) && wanted > 1999 && wanted < 2100 ? wanted : thisYear;
  const supabase = await createClient();
  const { data } = await supabase
    .from("holidays")
    .select("id, date, name, state")
    .eq("company_id", company.id)
    .gte("date", `${year}-01-01`)
    .lte("date", `${year}-12-31`)
    .order("date");

  return (
    <>
      <PageHeader
        title={`Holidays ${year}`}
        description="Company-wide holidays, and holidays that apply only in one state."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href={`/holidays?year=${year - 1}`}>← {year - 1}</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/holidays?year=${year + 1}`}>{year + 1} →</Link>
            </Button>
          </>
        }
      />
      <HolidayList
        companyId={company.id}
        year={year}
        holidays={data ?? []}
        canManage={canView(company, "calendar.manage") && !company.supportMode}
      />
    </>
  );
}
