import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { Categories } from "./categories-client";

export const metadata: Metadata = { title: "Time categories" };

export default async function TimeCategoriesPage() {
  const { company } = await requireCompanyPage("time.categories", "/settings/time-categories");
  const supabase = await createClient();
  const { data } = await supabase
    .from("time_categories")
    .select("id, name, active")
    .eq("company_id", company.id)
    .order("name");
  return (
    <>
      <PageHeader title="Time categories" description="Non-project time such as meetings, training and admin." />
      <Categories companyId={company.id} categories={data ?? []} readOnly={company.supportMode} />
    </>
  );
}
