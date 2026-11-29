import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";

import { ImportFlow } from "./import-flow";

export const metadata: Metadata = { title: "Import people" };

export default async function ImportPage() {
  const { company } = await requireCompanyPage("people.manage", "/people/import");
  return (
    <>
      <PageHeader
        title="Import people"
        description="Upload a CSV, check the preview, then import. If any row has a problem, nothing is imported."
      />
      <ImportFlow companyId={company.id} />
    </>
  );
}
