import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PLACEHOLDERS } from "@/features/onboarding/letters";
import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { AddItemForm, LetterTemplateForm, OnboardingSettingsForm, PolicyForm, TemplateItems } from "./settings-client";

export const metadata: Metadata = { title: "Onboarding settings" };

export default async function OnboardingSettingsPage() {
  const { company } = await requireCompanyPage("onboarding.manage", "/settings/onboarding");
  const supabase = await createClient();
  const [{ data: settings }, { data: templates }, { data: letters }, { data: policies }] = await Promise.all([
    supabase.from("onboarding_settings").select("*").eq("company_id", company.id).maybeSingle(),
    supabase
      .from("onboarding_templates")
      .select(
        "id, name, is_default, onboarding_template_items(id, title, kind, owner, required, due_offset_days, condition, sort)",
      )
      .eq("company_id", company.id)
      .eq("is_default", true),
    supabase
      .from("letter_templates")
      .select("id, kind, title, body")
      .eq("company_id", company.id)
      .eq("active", true)
      .order("kind"),
    supabase
      .from("company_policies")
      .select("id, code, title, version, body, active")
      .eq("company_id", company.id)
      .order("code")
      .order("version", { ascending: false }),
  ]);
  const readOnly = company.supportMode;
  const template = templates?.[0];
  const latest = new Map<string, NonNullable<typeof policies>[number]>();
  for (const p of policies ?? []) if (!latest.has(p.code)) latest.set(p.code, p);
  const published = new Set((policies ?? []).filter((p) => p.active).map((p) => p.code));

  return (
    <>
      <PageHeader
        title="Onboarding settings"
        description="When joiners are invited, the company details printed on letters, the joining checklist, letters and policies."
      />
      <div className="grid max-w-4xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Invitations and company details</CardTitle>
            <CardDescription>
              The company details appear on appointment and confirmation letters. Letters cannot be issued until the
              legal name, registered address and signatory are filled in.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OnboardingSettingsForm companyId={company.id} settings={settings} readOnly={readOnly} />
          </CardContent>
        </Card>

        {template ? (
          <Card>
            <CardHeader>
              <CardTitle>Joining checklist: {template.name}</CardTitle>
              <CardDescription>
                Copied to each new case when it starts; changes here do not touch open cases. Due days count from the
                join date (negative = before joining).
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6">
              <TemplateItems
                companyId={company.id}
                items={[...(template.onboarding_template_items ?? [])].sort((a, b) => a.sort - b.sort)}
                readOnly={readOnly}
              />
              {readOnly ? null : <AddItemForm companyId={company.id} templateId={template.id} />}
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Letter templates</CardTitle>
            <CardDescription>
              Fields in double braces are filled in when a letter is issued:{" "}
              {PLACEHOLDERS.map((p) => `{{${p}}}`).join(", ")}. Have the wording checked by your legal adviser; the
              state&apos;s Shops and Establishments rules may require more.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6">
            {(letters ?? []).map((l) => (
              <LetterTemplateForm key={l.id} companyId={company.id} template={l} readOnly={readOnly} />
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Policies</CardTitle>
            <CardDescription>
              Joiners acknowledge published policies during onboarding. Policies start as drafts: replace the sample
              text with your own and publish. Once someone has acknowledged a version, saving a change creates a new
              version.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6">
            {[...latest.values()].map((p) => (
              <PolicyForm
                key={p.code}
                companyId={company.id}
                policy={p}
                published={published.has(p.code)}
                readOnly={readOnly}
              />
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
