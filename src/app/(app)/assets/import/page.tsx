import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";

import { AssetImportFlow } from "../assets-client";

export const metadata: Metadata = { title: "Import assets" };

export default async function ImportAssetsPage() {
  const { company } = await requireCompanyPage("assets.manage", "/assets/import");
  if (company.supportMode) redirect("/assets");
  return (
    <>
      <PageHeader
        title="Import assets"
        description="Bring in your existing register. Everything is checked first; if one row has a problem, nothing is imported."
      />
      <AssetImportFlow companyId={company.id} />
    </>
  );
}
