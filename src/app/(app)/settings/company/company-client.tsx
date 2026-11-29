"use client";

import { useActionState, useMemo, useTransition } from "react";
import { toast } from "sonner";

import { Field, FormError, SubmitButton, useActionToast } from "@/components/shared/form";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { grantSupportAccess, revokeSupportAccess, updateCompanySettings } from "@/features/company/actions";
import { formatDateTime } from "@/lib/dates";

export function timeZones(current: string): string[] {
  const all = Intl.supportedValuesOf("timeZone");
  return all.includes(current) ? all : [current, ...all];
}

export function CompanySettingsForm({
  companyId,
  values,
  people,
  readOnly,
}: {
  companyId: string;
  values: { name: string; timezone: string; fallbackApproverId: string };
  people: { id: string; label: string }[];
  readOnly: boolean;
}) {
  const [state, action] = useActionState(updateCompanySettings, null);
  useActionToast(state?.ok ? state : null);
  const zones = useMemo(() => timeZones(values.timezone), [values.timezone]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>General</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4">
          <input type="hidden" name="companyId" value={companyId} />
          <fieldset disabled={readOnly} className="grid gap-4">
            <Field label="Company name" htmlFor="name">
              <Input id="name" name="name" defaultValue={values.name} required />
            </Field>
            <Field
              label="Time zone"
              htmlFor="timezone"
              hint="Dates such as leave days and holidays use this time zone."
            >
              <NativeSelect id="timezone" name="timezone" defaultValue={values.timezone}>
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field
              label="Fallback approver"
              htmlFor="fallbackApproverId"
              hint="Approves requests when someone has no active manager and no other admin can."
            >
              <NativeSelect id="fallbackApproverId" name="fallbackApproverId" defaultValue={values.fallbackApproverId}>
                <option value="">None</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </fieldset>
          <FormError state={state} />
          {readOnly ? null : (
            <div>
              <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

interface Grant {
  id: string;
  reason: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}

export function SupportAccess({
  companyId,
  grants,
  timezone,
}: {
  companyId: string;
  grants: Grant[];
  timezone: string;
}) {
  const [state, action] = useActionState(grantSupportAccess, null);
  useActionToast(state?.ok ? state : null);
  const [pending, start] = useTransition();
  const now = Date.now();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Support access</CardTitle>
        <CardDescription>
          Off by default. Lets the HRMS support team view (never change) your company data for up to 72 hours. Every
          grant and visit is logged.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <form action={action} className="grid gap-4">
          <input type="hidden" name="companyId" value={companyId} />
          <Field label="Reason" htmlFor="reason">
            <Textarea id="reason" name="reason" required minLength={5} maxLength={500} />
          </Field>
          <Field label="Hours" htmlFor="hours" hint="1 to 72.">
            <Input id="hours" name="hours" type="number" min={1} max={72} defaultValue={24} required className="w-28" />
          </Field>
          <FormError state={state} />
          <div>
            <SubmitButton pendingLabel="Granting…">Grant support access</SubmitButton>
          </div>
        </form>

        {grants.length ? (
          <ul className="divide-y rounded-md border text-sm">
            {grants.map((g) => {
              const status = g.revoked_at ? "revoked" : new Date(g.expires_at).getTime() <= now ? "expired" : "active";
              return (
                <li key={g.id} className="flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{g.reason}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(new Date(g.created_at), timezone)} →{" "}
                      {formatDateTime(new Date(g.expires_at), timezone)}
                    </p>
                  </div>
                  <StatusBadge
                    status={status === "active" ? "active" : status === "revoked" ? "cancelled" : "closed"}
                    label={status[0]!.toUpperCase() + status.slice(1)}
                  />
                  {status === "active" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() =>
                        start(async () => {
                          const res = await revokeSupportAccess(companyId, g.id);
                          if (res.ok) toast.success(res.message ?? "Revoked");
                          else toast.error(res.error);
                        })
                      }
                    >
                      Revoke
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
