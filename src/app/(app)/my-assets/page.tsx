import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { AcknowledgeButton, CancelRequestButton, RecoveryResponse, RequestForm } from "./my-assets-client";

export const metadata: Metadata = { title: "My assets" };

export default async function MyAssetsPage() {
  const { company } = await requireCompanyPage("assets.self", "/my-assets");
  const supabase = await createClient();
  const { data: me } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  if (!me) {
    return (
      <>
        <PageHeader title="My assets" />
        <EmptyState title="You have no employee record in this company" />
      </>
    );
  }
  const readOnly = company.supportMode;

  const [{ data: held }, { data: requests }, { data: recoveries }, { data: categories }, { data: reports }] =
    await Promise.all([
      supabase
        .from("asset_assignments")
        .select(
          "id, assigned_on, expected_return, acknowledged_at, returned_on, assets(tag, name, make, model, serial_no, asset_categories(name))",
        )
        .eq("employee_id", me)
        .order("assigned_on", { ascending: false }),
      supabase
        .from("asset_requests")
        .select("id, reason, status, decision_note, created_at, asset_categories(name)")
        .eq("employee_id", me)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("asset_recoveries")
        .select(
          "id, kind, loss_amount, amount, basis, respond_by, employee_response, decision, decision_note, settle_in, asset_assignments(assets(tag, name))",
        )
        .eq("employee_id", me)
        .order("created_at", { ascending: false }),
      supabase
        .from("asset_categories")
        .select("id, name")
        .eq("company_id", company.id)
        .eq("active", true)
        .order("name"),
      supabase.from("employees").select("id").eq("company_id", company.id).eq("manager_id", me),
    ]);

  const reportIds = (reports ?? []).map((r) => r.id);
  const { data: team } = reportIds.length
    ? await supabase
        .from("asset_assignments")
        .select("id, employee_id, assigned_on, acknowledged_at, assets(tag, name, asset_categories(name))")
        .in("employee_id", reportIds)
        .is("returned_on", null)
        .order("assigned_on")
    : { data: [] };
  const { data: people } = team?.length
    ? await supabase.rpc("company_directory", { p_company_id: company.id })
    : { data: [] };
  const nameOf = new Map((people ?? []).map((p) => [p.employee_id, p.full_name]));

  const current = (held ?? []).filter((a) => !a.returned_on);
  const past = (held ?? []).filter((a) => a.returned_on);
  const openRecoveries = (recoveries ?? []).filter((r) => !r.decision);

  return (
    <>
      <PageHeader
        title="My assets"
        description="Company equipment in your care. Confirm what you receive; it is how the company knows it reached you."
      />
      <div className="grid gap-8">
        {openRecoveries.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Proposed recoveries</h2>
            {openRecoveries.map((r) => (
              <Card key={r.id}>
                <CardHeader>
                  <CardTitle className="text-base">
                    {r.asset_assignments?.assets?.name} ({r.asset_assignments?.assets?.tag}): {formatINR(r.amount)} for{" "}
                    {r.kind.replace("_", " ")}
                  </CardTitle>
                  <CardDescription>
                    Stated loss {formatINR(r.loss_amount)}. Basis: {r.basis}. You can respond until{" "}
                    {formatDate(r.respond_by)}; HR decides after that, or once you respond.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {r.employee_response ? (
                    <p className="text-sm">Your response: {r.employee_response}</p>
                  ) : readOnly ? null : (
                    <RecoveryResponse companyId={company.id} recoveryId={r.id} />
                  )}
                </CardContent>
              </Card>
            ))}
          </section>
        ) : null}

        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">With you now</h2>
          {current.length === 0 ? (
            <EmptyState title="No company assets with you" />
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Asset</TableHead>
                    <TableHead>Tag</TableHead>
                    <TableHead>Serial</TableHead>
                    <TableHead>Since</TableHead>
                    <TableHead>Receipt</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {current.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>
                        <div className="font-medium">{a.assets?.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {[a.assets?.asset_categories?.name, a.assets?.make, a.assets?.model]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </TableCell>
                      <TableCell>{a.assets?.tag}</TableCell>
                      <TableCell>{a.assets?.serial_no ?? "—"}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(a.assigned_on)}
                        {a.expected_return ? (
                          <div className="text-xs text-muted-foreground">Return by {formatDate(a.expected_return)}</div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {a.acknowledged_at ? (
                          <span className="text-sm text-muted-foreground">
                            Confirmed {formatDateTime(new Date(a.acknowledged_at), company.timezone)}
                          </span>
                        ) : readOnly ? (
                          <StatusBadge status="pending" label="Not confirmed" />
                        ) : (
                          <AcknowledgeButton companyId={company.id} assignmentId={a.id} />
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            Something wrong with an asset? Tell HR or IT; they record repairs and damage in the register.
          </p>
        </section>

        <section className="grid gap-3 md:grid-cols-2">
          <div className="grid content-start gap-3">
            <h2 className="text-lg font-semibold">Request an asset</h2>
            {readOnly ? (
              <EmptyState title="Requests are not available in support view" />
            ) : (
              <RequestForm companyId={company.id} categories={categories ?? []} />
            )}
          </div>
          <div className="grid content-start gap-3">
            <h2 className="text-lg font-semibold">Your requests</h2>
            {(requests ?? []).length === 0 ? (
              <EmptyState title="No requests yet" />
            ) : (
              <ul className="grid gap-2">
                {(requests ?? []).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
                    <span className="font-medium">{r.asset_categories?.name}</span>
                    <StatusBadge status={r.status} />
                    <span className="text-muted-foreground">{r.reason}</span>
                    {r.decision_note ? (
                      <span className="w-full text-muted-foreground">Note: {r.decision_note}</span>
                    ) : null}
                    {!readOnly && (r.status === "pending" || r.status === "approved") ? (
                      <CancelRequestButton companyId={company.id} requestId={r.id} />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {team?.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Your team&apos;s assets</h2>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Person</TableHead>
                    <TableHead>Asset</TableHead>
                    <TableHead>Tag</TableHead>
                    <TableHead>Since</TableHead>
                    <TableHead>Receipt</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {team.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>{nameOf.get(a.employee_id) ?? "—"}</TableCell>
                      <TableCell>{a.assets?.name}</TableCell>
                      <TableCell>{a.assets?.tag}</TableCell>
                      <TableCell>{formatDate(a.assigned_on)}</TableCell>
                      <TableCell>{a.acknowledged_at ? "Confirmed" : "Not confirmed"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </section>
        ) : null}

        {past.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Returned</h2>
            <ul className="grid gap-1 text-sm text-muted-foreground">
              {past.map((a) => (
                <li key={a.id}>
                  {a.assets?.name} ({a.assets?.tag}): {formatDate(a.assigned_on)} to {formatDate(a.returned_on!)}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </>
  );
}
