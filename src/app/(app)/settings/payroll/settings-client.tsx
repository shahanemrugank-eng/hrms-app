"use client";

import { useState } from "react";

import { Field, FormError, SubmitButton, useActionToast, useFormAction } from "@/components/shared/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { saveComponent, saveSettings } from "@/features/payroll/actions";

export function PayrollSettingsForm({
  companyId,
  readOnly,
  settings,
}: {
  companyId: string;
  readOnly: boolean;
  settings: {
    proration_basis: string;
    require_second_approver: boolean;
    pf_on_full_wages: boolean;
    pf_code: string;
    esi_code: string;
  };
}) {
  const [state, onSubmit, pending] = useFormAction(saveSettings);
  useActionToast(state);
  return (
    <form onSubmit={onSubmit} className="grid max-w-2xl gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      <fieldset disabled={readOnly} className="grid gap-4">
        <Field label="Prorate pay by" htmlFor="ps-basis" hint="Used for joiners, leavers, revisions and loss of pay.">
          <NativeSelect id="ps-basis" name="proration_basis" defaultValue={settings.proration_basis}>
            <option value="calendar_days">Calendar days in the month</option>
            <option value="working_days">Working days in the month</option>
            <option value="fixed_30">A fixed 30 days</option>
          </NativeSelect>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="require_second_approver"
            defaultChecked={settings.require_second_approver}
            className="size-4"
          />
          Require a second person to approve (not the one who computed)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="pf_on_full_wages"
            defaultChecked={settings.pf_on_full_wages}
            className="size-4"
          />
          New salaries default to PF on full wages
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="PF establishment code" htmlFor="ps-pf">
            <Input id="ps-pf" name="pf_code" defaultValue={settings.pf_code} maxLength={40} />
          </Field>
          <Field label="ESI employer code" htmlFor="ps-esi">
            <Input id="ps-esi" name="esi_code" defaultValue={settings.esi_code} maxLength={40} />
          </Field>
        </div>
      </fieldset>
      {readOnly ? null : (
        <div className="flex items-center gap-3">
          <SubmitButton pending={pending} pendingLabel="Saving…">
            Save
          </SubmitButton>
          <FormError state={state} />
        </div>
      )}
    </form>
  );
}

type Component = {
  id: string;
  name: string;
  code: string;
  type: string;
  counts_as_wage: boolean;
  prorated: boolean;
  active: boolean;
  sort: number;
};

function ComponentForm({ companyId, c, onDone }: { companyId: string; c?: Component; onDone: () => void }) {
  const [state, onSubmit, pending] = useFormAction(
    async (prev: Awaited<ReturnType<typeof saveComponent>> | null, form: FormData) => {
      const res = await saveComponent(prev, form);
      if (res.ok) onDone();
      return res;
    },
  );
  useActionToast(state);
  const id = c?.id ?? "new";
  return (
    <form onSubmit={onSubmit} className="grid gap-3 rounded-md border p-3 sm:grid-cols-4">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="id" value={c?.id ?? ""} />
      <Field label="Name" htmlFor={`cn-${id}`}>
        <Input id={`cn-${id}`} name="name" required maxLength={60} defaultValue={c?.name} />
      </Field>
      <Field label="Code" htmlFor={`cc-${id}`}>
        <Input id={`cc-${id}`} name="code" required defaultValue={c?.code} readOnly={!!c} placeholder="CONVEYANCE" />
      </Field>
      <Field label="Type" htmlFor={`ct-${id}`}>
        <NativeSelect id={`ct-${id}`} name="type" defaultValue={c?.type ?? "earning"} disabled={!!c}>
          <option value="earning">Earning</option>
          <option value="deduction">Deduction</option>
        </NativeSelect>
      </Field>
      <Field label="Order" htmlFor={`cs-${id}`}>
        <Input id={`cs-${id}`} name="sort" type="number" min={0} max={999} defaultValue={c?.sort ?? 100} />
      </Field>
      {c ? <input type="hidden" name="type" value={c.type} /> : null}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="counts_as_wage" defaultChecked={c?.counts_as_wage ?? false} className="size-4" />
        Counts as wages
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="prorated" defaultChecked={c?.prorated ?? true} className="size-4" />
        Prorated by days
      </label>
      {c ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={c.active} className="size-4" />
          Active
        </label>
      ) : null}
      <div className="flex items-center gap-2 sm:col-span-4">
        <SubmitButton size="sm" pending={pending} pendingLabel="Saving…">
          Save component
        </SubmitButton>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <FormError state={state} />
      </div>
    </form>
  );
}

export function Components({
  companyId,
  readOnly,
  components,
}: {
  companyId: string;
  readOnly: boolean;
  components: Component[];
}) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <div className="grid max-w-3xl gap-3">
      <ul className="divide-y rounded-md border text-sm">
        {components.map((c) => (
          <li key={c.id} className="grid gap-2 p-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-medium">{c.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{c.code}</span>
              <span className="text-muted-foreground">
                {c.type === "earning" ? "Earning" : "Deduction"}
                {c.counts_as_wage ? " · wages" : ""}
                {c.prorated ? " · prorated" : " · fixed"}
              </span>
              {c.active ? null : <Badge variant="outline">Inactive</Badge>}
              {readOnly ? null : (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => setEditing(editing === c.id ? null : c.id)}
                >
                  Edit
                </Button>
              )}
            </div>
            {editing === c.id ? <ComponentForm companyId={companyId} c={c} onDone={() => setEditing(null)} /> : null}
          </li>
        ))}
      </ul>
      {readOnly ? null : editing === "new" ? (
        <ComponentForm companyId={companyId} onDone={() => setEditing(null)} />
      ) : (
        <div>
          <Button variant="outline" onClick={() => setEditing("new")}>
            Add component
          </Button>
        </div>
      )}
    </div>
  );
}
