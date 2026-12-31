import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { AssetSettingsForm, CategoryEditor } from "../../assets/assets-client";

export const metadata: Metadata = { title: "Asset settings" };

export default async function AssetSettingsPage() {
  const { company } = await requireCompanyPage("assets.manage", "/settings/assets");
  const supabase = await createClient();
  const [{ data: settings }, { data: categories }] = await Promise.all([
    supabase.from("asset_settings").select("*").eq("company_id", company.id).maybeSingle(),
    supabase.from("asset_categories").select("*").eq("company_id", company.id).order("name"),
  ]);
  const readOnly = company.supportMode;

  return (
    <>
      <PageHeader title="Asset settings" description="Categories of equipment and the rules for recoveries." />
      <div className="grid max-w-4xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Recoveries and warranty</CardTitle>
            <CardDescription>
              Before anything is recovered for damage or loss, the employee is told and given time to respond.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {readOnly ? (
              <p className="text-sm">
                Response window {settings?.recovery_response_days ?? 7} days · warranty notice{" "}
                {settings?.warranty_notice_days ?? 30} days
              </p>
            ) : (
              <AssetSettingsForm
                companyId={company.id}
                responseDays={settings?.recovery_response_days ?? 7}
                warrantyDays={settings?.warranty_notice_days ?? 30}
              />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Categories</CardTitle>
            <CardDescription>
              Wipe on return: devices with data go to repair until wiped. Perquisite review: flags items (phones,
              vehicles, furniture at home) that may be a taxable perquisite if used privately.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {(categories ?? []).map((c) =>
              readOnly ? (
                <p key={c.id} className="text-sm">
                  {c.name} <code className="text-xs text-muted-foreground">{c.code}</code>
                  {c.active ? "" : " (inactive)"}
                </p>
              ) : (
                <CategoryEditor
                  key={c.id}
                  companyId={company.id}
                  row={{
                    id: c.id,
                    code: c.code,
                    name: c.name,
                    needsSerial: c.needs_serial,
                    returnable: c.returnable,
                    wipeOnReturn: c.wipe_on_return,
                    perquisiteFlag: c.perquisite_flag as "none" | "review",
                    active: c.active,
                  }}
                />
              ),
            )}
            {readOnly ? null : (
              <CategoryEditor
                companyId={company.id}
                row={{
                  id: null,
                  code: "",
                  name: "",
                  needsSerial: false,
                  returnable: true,
                  wipeOnReturn: false,
                  perquisiteFlag: "none",
                  active: true,
                }}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
