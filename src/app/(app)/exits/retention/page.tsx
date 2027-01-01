import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, formatDateTime, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { EraseButton } from "../exit-client";

export const metadata: Metadata = { title: "Retention and erasure" };

export default async function RetentionPage() {
  const { company } = await requireCompanyPage("exit.manage", "/exits/retention");
  const supabase = await createClient();
  const today = todayIn(company.timezone);
  const [{ data: holds }, { data: people }] = await Promise.all([
    supabase
      .from("retention_holds")
      .select("id, employee_id, exit_date, erase_after, optional_erase_after, optional_erased_at")
      .eq("company_id", company.id)
      .order("optional_erase_after"),
    supabase.rpc("company_directory", { p_company_id: company.id }),
  ]);
  const who = new Map((people ?? []).map((p) => [p.employee_id, p.full_name]));

  return (
    <>
      <PageHeader
        title="Retention and erasure"
        description="Former employees' records. Payroll, tax, PF, ESI and gratuity records are kept for the statutory period; optional personal data can be erased after it is no longer needed."
        actions={
          <Link href="/exits" className="text-sm font-medium underline-offset-4 hover:underline">
            All exits
          </Link>
        }
      />
      {holds?.length ? (
        <div className="max-w-5xl rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Former employee</TableHead>
                <TableHead>Last day</TableHead>
                <TableHead>Keep records until</TableHead>
                <TableHead>Optional data</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {holds.map((h) => (
                <TableRow key={h.id}>
                  <TableCell>{who.get(h.employee_id) ?? "Former employee"}</TableCell>
                  <TableCell>{formatDate(h.exit_date)}</TableCell>
                  <TableCell>{formatDate(h.erase_after)}</TableCell>
                  <TableCell>
                    {h.optional_erased_at
                      ? `Erased ${formatDateTime(new Date(h.optional_erased_at), company.timezone)}`
                      : `Can be erased from ${formatDate(h.optional_erase_after)}`}
                  </TableCell>
                  <TableCell className="text-right">
                    {!company.supportMode && !h.optional_erased_at && h.optional_erase_after <= today ? (
                      <EraseButton companyId={company.id} employeeId={h.employee_id} />
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <EmptyState title="No former employees yet" description="A record appears here when an exit is closed." />
      )}
    </>
  );
}
