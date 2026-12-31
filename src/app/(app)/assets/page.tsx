import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ASSET_STATUSES, STATUS_LABEL } from "@/features/assets/schemas";
import { requireCompanyPage } from "@/lib/auth/session";
import { addDays, formatDate, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

import { AssetForm, ExportButton } from "./assets-client";

export const metadata: Metadata = { title: "Assets" };

export default async function AssetRegister({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const { company } = await requireCompanyPage("assets.manage", "/assets");
  const { status, q } = await searchParams;
  const filter = (ASSET_STATUSES as readonly string[]).includes(status ?? "") ? status! : null;
  const supabase = await createClient();
  const readOnly = company.supportMode;
  const today = todayIn(company.timezone);

  let query = supabase
    .from("assets")
    .select(
      "id, tag, name, serial_no, status, condition, warranty_until, asset_categories(name), asset_assignments(employee_id, returned_on, acknowledged_at)",
    )
    .eq("company_id", company.id)
    .order("tag")
    .limit(500);
  if (filter) query = query.eq("status", filter);
  if (q?.trim()) {
    const term = q.trim().replace(/[%,()]/g, "");
    query = query.or(`tag.ilike.%${term}%,name.ilike.%${term}%,serial_no.ilike.%${term}%`);
  }
  const [{ data: assets }, { data: counts }, { data: categories }, { data: people }, { count: pendingRecoveries }] =
    await Promise.all([
      query,
      supabase.from("assets").select("status").eq("company_id", company.id),
      supabase
        .from("asset_categories")
        .select("id, name, needs_serial")
        .eq("company_id", company.id)
        .eq("active", true)
        .order("name"),
      supabase.rpc("company_directory", { p_company_id: company.id }),
      supabase
        .from("asset_recoveries")
        .select("id", { count: "exact", head: true })
        .eq("company_id", company.id)
        .is("decision", null),
    ]);
  const nameOf = new Map((people ?? []).map((p) => [p.employee_id, p.full_name]));
  const tally = new Map<string, number>();
  for (const a of counts ?? []) tally.set(a.status, (tally.get(a.status) ?? 0) + 1);
  const unconfirmed = (assets ?? []).filter((a) =>
    a.asset_assignments.some((x) => !x.returned_on && !x.acknowledged_at),
  ).length;
  const soon = addDays(today, 30);

  return (
    <>
      <PageHeader
        title="Assets"
        description="The company's equipment: who has what, its condition and its history."
        actions={
          <div className="flex flex-wrap gap-2">
            <ExportButton companyId={company.id} />
            <Button asChild variant="outline">
              <Link href="/assets/recoveries">Recoveries{pendingRecoveries ? ` (${pendingRecoveries})` : ""}</Link>
            </Button>
            {readOnly ? null : (
              <Button asChild variant="outline">
                <Link href="/assets/import">Import CSV</Link>
              </Button>
            )}
          </div>
        }
      />

      <nav className="mb-4 flex flex-wrap gap-2 text-sm" aria-label="Filter by status">
        <FilterLink href="/assets" active={!filter} label={`All (${counts?.length ?? 0})`} />
        {ASSET_STATUSES.map((s) => (
          <FilterLink
            key={s}
            href={`/assets?status=${s}`}
            active={filter === s}
            label={`${STATUS_LABEL[s]} (${tally.get(s) ?? 0})`}
          />
        ))}
      </nav>
      <form className="mb-4 flex max-w-md gap-2" action="/assets">
        {filter ? <input type="hidden" name="status" value={filter} /> : null}
        <input
          name="q"
          defaultValue={q}
          placeholder="Search tag, name or serial"
          aria-label="Search"
          className="h-9 flex-1 rounded-md border border-input bg-transparent px-3 text-sm"
        />
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      {unconfirmed ? (
        <p className="mb-4 text-sm text-muted-foreground">
          {unconfirmed} handed-over asset(s) not yet confirmed by the employee.
        </p>
      ) : null}

      {(assets ?? []).length === 0 ? (
        <EmptyState title="No assets here" description="Add one below, or import your existing register from a CSV." />
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tag</TableHead>
                <TableHead>Asset</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>With</TableHead>
                <TableHead>Warranty</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(assets ?? []).map((a) => {
                const open = a.asset_assignments.find((x) => !x.returned_on);
                return (
                  <TableRow key={a.id}>
                    <TableCell>
                      <Link className="font-medium underline-offset-4 hover:underline" href={`/assets/${a.id}`}>
                        {a.tag}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {a.name}
                      <div className="text-xs text-muted-foreground">
                        {[a.asset_categories?.name, a.serial_no].filter(Boolean).join(" · ")}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={a.status} label={STATUS_LABEL[a.status]} />
                    </TableCell>
                    <TableCell>
                      {open ? (
                        <>
                          {nameOf.get(open.employee_id) ?? "—"}
                          {open.acknowledged_at ? null : (
                            <div className="text-xs text-muted-foreground">Receipt not confirmed</div>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "whitespace-nowrap",
                        a.warranty_until && a.warranty_until <= soon && a.status !== "retired" && "text-amber-700",
                      )}
                    >
                      {a.warranty_until ? formatDate(a.warranty_until) : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {readOnly ? null : (
        <Card className="mt-8 max-w-3xl">
          <CardHeader>
            <CardTitle>Add an asset</CardTitle>
          </CardHeader>
          <CardContent>
            <AssetForm
              companyId={company.id}
              categories={(categories ?? []).map((c) => ({ id: c.id, name: c.name, needsSerial: c.needs_serial }))}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}

function FilterLink({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn("rounded-full border px-3 py-1", active ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
    >
      {label}
    </Link>
  );
}
