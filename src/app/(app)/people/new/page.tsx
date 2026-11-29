import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { AddPersonForm } from "./add-person-form";

export const metadata: Metadata = { title: "Add person" };

export default async function AddPersonPage() {
  const { company } = await requireCompanyPage("people.manage", "/people/new");
  const supabase = await createClient();
  const [depts, weeks, people] = await Promise.all([
    supabase.from("departments").select("name").eq("company_id", company.id).order("name"),
    supabase.from("work_weeks").select("name, is_default").eq("company_id", company.id).order("name"),
    supabase.from("employees").select("code").eq("company_id", company.id).order("code"),
  ]);
  return (
    <>
      <PageHeader
        title="Add person"
        description="They get an email invitation to set their password. Existing members can be added too."
      />
      <AddPersonForm
        companyId={company.id}
        departments={(depts.data ?? []).map((d) => d.name)}
        workWeeks={(weeks.data ?? []).map((w) => w.name)}
        managerCodes={(people.data ?? []).map((p) => p.code)}
      />
    </>
  );
}
