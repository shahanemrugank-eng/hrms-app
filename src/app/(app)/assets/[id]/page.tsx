import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EVENT_LABEL, STATUS_LABEL } from "@/features/assets/schemas";
import { requireCompanyPage } from "@/lib/auth/session";
import { compareDates, formatDate, formatDateTime, todayIn } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { AssetForm, AssignForm, EventForm, RecoveryForm, ReturnForm } from "../assets-client";

export const metadata: Metadata = { title: "Asset" };

export default async function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { company } = await requireCompanyPage("assets.manage", `/assets/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const readOnly = company.supportMode;
  const today = todayIn(company.timezone);

  const { data: asset } = await supabase
    .from("assets")
    .select(
      "*, asset_categories(id, name, needs_serial, wipe_on_return, returnable, perquisite_flag), asset_financials(*)",
    )
    .eq("id", id)
    .eq("company_id", company.id)
    .maybeSingle();
  if (!asset) notFound();

  const [
    { data: assignments },
    { data: events },
    { data: people },
    { data: categories },
    { data: requests },
    { data: recoveries },
  ] = await Promise.all([
    supabase.from("asset_assignments").select("*").eq("asset_id", id).order("assigned_on", { ascending: false }),
    supabase.from("asset_events").select("*").eq("asset_id", id).order("created_at", { ascending: false }),
    supabase.rpc("company_directory", { p_company_id: company.id }),
    supabase.from("asset_categories").select("id, name, needs_serial").eq("company_id", company.id).order("name"),
    supabase
      .from("asset_requests")
      .select("id, employee_id, reason")
      .eq("company_id", company.id)
      .eq("category_id", asset.category_id)
      .eq("status", "approved"),
    supabase
      .from("asset_recoveries")
      .select("id, assignment_id, amount, decision, settle_in")
      .eq("company_id", company.id),
  ]);
  const byEmployee = new Map((people ?? []).map((p) => [p.employee_id, p]));
  const name = (e: string) => byEmployee.get(e)?.full_name ?? "Someone";
  const open = (assignments ?? []).find((a) => !a.returned_on);
  const lastClosed = (assignments ?? []).find((a) => a.returned_on);
  const recoveryFor = new Map((recoveries ?? []).map((r) => [r.assignment_id, r]));
  const cat = asset.asset_categories;
  // One row per asset (asset_id is its key), though the generated types show the join as a list.
  const fin = asset.asset_financials[0];
  // Active people only: someone who has left cannot be handed an asset (the database refuses it too).
  const assignable = (people ?? [])
    .filter((p) => p.membership_status !== "inactive" && (!p.exit_date || compareDates(p.exit_date, today) >= 0))
    .map((p) => ({ id: p.employee_id, name: `${p.full_name} (${p.code})` }));
  // Recovery can be proposed for the current or the most recent holder, once they had confirmed receipt.
  const recoveryTarget = open ?? lastClosed;

  return (
    <>
      <PageHeader
        title={`${asset.tag} · ${asset.name}`}
        description={[cat?.name, asset.make, asset.model, asset.serial_no ? `S/N ${asset.serial_no}` : null]
          .filter(Boolean)
          .join(" · ")}
        actions={<StatusBadge status={asset.status} label={STATUS_LABEL[asset.status]} />}
      />
      <p className="mb-6 text-sm">
        <Link href="/assets" className="underline underline-offset-4">
          Back to the register
        </Link>
      </p>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="grid content-start gap-6">
          {open ? (
            <Card>
              <CardHeader>
                <CardTitle>With {name(open.employee_id)}</CardTitle>
                <CardDescription>
                  Since {formatDate(open.assigned_on)}
                  {open.expected_return ? `, due back ${formatDate(open.expected_return)}` : ""}.{" "}
                  {open.acknowledged_at
                    ? `Receipt confirmed ${formatDateTime(new Date(open.acknowledged_at), company.timezone)}.`
                    : "Receipt not yet confirmed by the employee."}
                </CardDescription>
              </CardHeader>
              {readOnly ? null : (
                <CardContent>
                  <ReturnForm
                    companyId={company.id}
                    assignmentId={open.id}
                    wipeNeeded={!!cat?.wipe_on_return}
                    today={today}
                  />
                </CardContent>
              )}
            </Card>
          ) : asset.status === "in_stock" && !readOnly ? (
            <Card>
              <CardHeader>
                <CardTitle>Hand over</CardTitle>
                <CardDescription>The employee is notified and asked to confirm receipt.</CardDescription>
              </CardHeader>
              <CardContent>
                <AssignForm
                  companyId={company.id}
                  assetId={asset.id}
                  people={assignable}
                  requests={(requests ?? []).map((r) => ({
                    id: r.id,
                    employeeId: r.employee_id,
                    name: `${name(r.employee_id)}: ${r.reason.slice(0, 60)}`,
                  }))}
                  today={today}
                />
              </CardContent>
            </Card>
          ) : null}

          {!readOnly && asset.status !== "retired" ? (
            <Card>
              <CardHeader>
                <CardTitle>Record an event</CardTitle>
                <CardDescription>
                  {asset.status === "in_repair" && cat?.wipe_on_return
                    ? "A returned device with data must be wiped before it goes back into stock."
                    : "Repairs, damage, loss and retirement are kept in the history."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <EventForm companyId={company.id} assetId={asset.id} status={asset.status} />
              </CardContent>
            </Card>
          ) : null}

          {recoveryTarget && !readOnly && !recoveryFor.has(recoveryTarget.id) ? (
            <Card>
              <CardHeader>
                <CardTitle>Recover a loss from {name(recoveryTarget.employee_id)}</CardTitle>
                <CardDescription>
                  Only for damage or loss caused by the employee&apos;s neglect or default, and only if they confirmed
                  receipt.
                  {recoveryTarget.acknowledged_at ? "" : " They have not confirmed receipt, so this will be refused."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <RecoveryForm companyId={company.id} assignmentId={recoveryTarget.id} />
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>History</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="grid gap-3 text-sm">
                {(events ?? []).map((e) => {
                  const a = e.assignment_id ? (assignments ?? []).find((x) => x.id === e.assignment_id) : undefined;
                  return (
                    <li key={e.id} className="grid gap-0.5 border-l-2 pl-3">
                      <span className="font-medium">
                        {EVENT_LABEL[e.kind] ?? e.kind}
                        {a ? ` · ${name(a.employee_id)}` : ""}
                        {e.cost ? ` · ${formatINR(e.cost)}` : ""}
                      </span>
                      <span className="text-muted-foreground">
                        {formatDate(e.on_date)}
                        {e.note ? ` · ${e.note}` : ""}
                      </span>
                    </li>
                  );
                })}
              </ol>
              {(assignments ?? []).some((a) => a.returned_on) ? (
                <div className="mt-6 grid gap-1 text-sm">
                  <h3 className="font-medium">Past holders</h3>
                  {(assignments ?? [])
                    .filter((a) => a.returned_on)
                    .map((a) => {
                      const r = recoveryFor.get(a.id);
                      return (
                        <p key={a.id} className="text-muted-foreground">
                          {name(a.employee_id)}: {formatDate(a.assigned_on)} to {formatDate(a.returned_on!)}, returned{" "}
                          {a.return_condition}
                          {a.wiped === false ? ", not wiped" : ""}
                          {r ? ` · recovery ${formatINR(r.amount)} ${r.decision ?? "pending"}` : ""}
                        </p>
                      );
                    })}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <Card className="content-start">
          <CardHeader>
            <CardTitle>Details</CardTitle>
            <CardDescription>
              Condition: {asset.condition}
              {cat?.perquisite_flag === "review"
                ? " · may be a taxable perquisite if used privately: check with payroll"
                : ""}
              {asset.retired_reason ? ` · retired (${asset.retired_reason})` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {readOnly || asset.status === "retired" ? (
              <dl className="grid gap-2 text-sm">
                <Row k="Location" v={asset.location} />
                <Row k="Warranty until" v={asset.warranty_until ? formatDate(asset.warranty_until) : null} />
                <Row k="Purchased" v={fin?.purchase_date ? formatDate(fin.purchase_date) : null} />
                <Row k="Cost" v={fin?.cost != null ? formatINR(fin.cost) : null} />
                <Row k="Vendor" v={fin?.vendor} />
                <Row k="Invoice" v={fin?.invoice_no} />
                <Row k="Notes" v={asset.notes} />
              </dl>
            ) : (
              <AssetForm
                companyId={company.id}
                categories={(categories ?? []).map((c) => ({ id: c.id, name: c.name, needsSerial: c.needs_serial }))}
                initial={{
                  id: asset.id,
                  tag: asset.tag,
                  categoryId: asset.category_id,
                  name: asset.name,
                  make: asset.make ?? "",
                  model: asset.model ?? "",
                  serialNo: asset.serial_no ?? "",
                  warrantyUntil: asset.warranty_until ?? "",
                  location: asset.location ?? "",
                  condition: asset.condition,
                  notes: asset.notes ?? "",
                  purchaseDate: fin?.purchase_date ?? "",
                  cost: fin?.cost != null ? String(fin.cost) : "",
                  vendor: fin?.vendor ?? "",
                  invoiceNo: fin?.invoice_no ?? "",
                }}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Row({ k, v }: { k: string; v: string | null | undefined }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="text-right">{v || "—"}</dd>
    </div>
  );
}
