import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { DepartmentList } from "./departments-client";

export const metadata: Metadata = { title: "Departments" };

export default async function DepartmentsPage() {
  const { company } = await requireCompanyPage("people.manage", "/settings/departments");
  const supabase = await createClient();
  const [{ data: depts }, { data: emps }] = await Promise.all([
    supabase.from("departments").select("id, name").eq("company_id", company.id).order("name"),
    supabase.from("employees").select("department_id").eq("company_id", company.id),
  ]);
  const counts = new Map<string, number>();
  for (const e of emps ?? []) if (e.department_id) counts.set(e.department_id, (counts.get(e.department_id) ?? 0) + 1);
  return (
    <>
      <PageHeader title="Departments" />
      <DepartmentList
        companyId={company.id}
        readOnly={company.supportMode}
        departments={(depts ?? []).map((d) => ({ ...d, people: counts.get(d.id) ?? 0 }))}
      />
    </>
  );
}
