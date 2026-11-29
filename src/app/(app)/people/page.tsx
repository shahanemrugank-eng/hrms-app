import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { getDirectory } from "@/features/people/queries";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { todayIn } from "@/lib/dates";

import { DirectoryTable } from "./directory-table";

export const metadata: Metadata = { title: "People" };

export default async function PeoplePage() {
  const { company } = await requireCompanyPage("people.read", "/people");
  const people = await getDirectory(company.id, todayIn(company.timezone));
  const manage = canView(company, "people.manage") && !company.supportMode;

  return (
    <>
      <PageHeader
        title="People"
        description={`${people.filter((p) => p.status === "active").length} active`}
        actions={
          manage ? (
            <>
              <Button asChild variant="outline">
                <Link href="/people/import">Import CSV</Link>
              </Button>
              <Button asChild>
                <Link href="/people/new">Add person</Link>
              </Button>
            </>
          ) : null
        }
      />
      <DirectoryTable people={people} />
    </>
  );
}
