"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Field, FormError, SubmitButton, useFormAction } from "@/components/shared/form";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  addTemplateItem,
  removeTemplateItem,
  saveLetterTemplate,
  saveOnboardingSettings,
  savePolicy,
  updateTemplateItem,
} from "@/features/onboarding/actions";
import { OWNER_LABELS } from "@/features/onboarding/labels";
import type { ActionResult } from "@/lib/action";

function withToast(action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>) {
  return async (prev: ActionResult | null, form: FormData) => {
    const res = await action(prev, form);
    if (res.ok) toast.success(res.message ?? "Saved");
    return res;
  };
}
const saveSettings = withToast(saveOnboardingSettings);
const saveLetter = withToast(saveLetterTemplate);
const savePolicyToast = withToast(savePolicy);
const addItem = withToast(addTemplateItem);

interface Settings {
  invite_days_before: number;
  legal_name: string | null;
  registered_address: string | null;
  registration_no: string | null;
  signatory_name: string | null;
  signatory_designation: string | null;
}

export function OnboardingSettingsForm({
  companyId,
  settings,
  readOnly,
}: {
  companyId: string;
  settings: Settings | null;
  readOnly: boolean;
}) {
  const [state, onSubmit, pending] = useFormAction(saveSettings);
  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="companyId" value={companyId} />
      <fieldset disabled={readOnly} className="contents">
        <Field
          label="Send the invitation this many days before joining"
          htmlFor="invite_days_before"
          hint="0 to 7. Invitation links expire after 7 days."
        >
          <Input
            id="invite_days_before"
            name="invite_days_before"
            type="number"
            min={0}
            max={7}
            defaultValue={settings?.invite_days_before ?? 7}
            required
          />
        </Field>
        <Field label="Legal name" htmlFor="legal_name">
          <Input id="legal_name" name="legal_name" defaultValue={settings?.legal_name ?? ""} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Registered address" htmlFor="registered_address">
            <Textarea
              id="registered_address"
              name="registered_address"
              rows={2}
              defaultValue={settings?.registered_address ?? ""}
            />
          </Field>
        </div>
        <Field label="CIN or LLPIN" htmlFor="registration_no">
          <Input id="registration_no" name="registration_no" defaultValue={settings?.registration_no ?? ""} />
        </Field>
        <span />
        <Field label="Signatory name" htmlFor="signatory_name">
          <Input id="signatory_name" name="signatory_name" defaultValue={settings?.signatory_name ?? ""} />
        </Field>
        <Field label="Signatory designation" htmlFor="signatory_designation">
          <Input
            id="signatory_designation"
            name="signatory_designation"
            defaultValue={settings?.signatory_designation ?? ""}
          />
        </Field>
      </fieldset>
      <div className="sm:col-span-2">
        <FormError state={state} />
        {readOnly ? null : (
          <SubmitButton pending={pending} pendingLabel="Saving…">
            Save
          </SubmitButton>
        )}
      </div>
    </form>
  );
}

interface Item {
  id: string;
  title: string;
  kind: string;
  owner: string;
  required: boolean;
  due_offset_days: number;
  condition: string | null;
}

export function TemplateItems({ companyId, items, readOnly }: { companyId: string; items: Item[]; readOnly: boolean }) {
  return (
    <ul className="grid gap-2">
      {items.map((i) => (
        <ItemRow key={i.id} companyId={companyId} item={i} readOnly={readOnly} />
      ))}
    </ul>
  );
}

function ItemRow({ companyId, item, readOnly }: { companyId: string; item: Item; readOnly: boolean }) {
  const [pending, start] = useTransition();
  const [days, setDays] = useState(String(item.due_offset_days));
  const save = (required: boolean, due: number) =>
    start(async () => {
      const res = await updateTemplateItem({ companyId, id: item.id, required, due_offset_days: due });
      if (res.ok) toast.success("Saved");
      else toast.error(res.error);
    });
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-md border p-2 text-sm">
      <span className="min-w-48 flex-1 font-medium">{item.title}</span>
      <span className="text-xs text-muted-foreground">
        {OWNER_LABELS[item.owner] ?? item.owner}
        {item.condition === "probation" ? " · only for probation" : ""}
      </span>
      <label className="flex items-center gap-1 text-xs">
        <input
          type="checkbox"
          checked={item.required}
          disabled={readOnly || pending}
          onChange={(e) => save(e.target.checked, Number(days))}
        />
        Required
      </label>
      {item.condition === "probation" ? (
        <span className="w-28 text-xs text-muted-foreground">14 days before probation ends</span>
      ) : (
        <label className="flex items-center gap-1 text-xs">
          Due day
          <Input
            aria-label={`Due day for ${item.title}`}
            className="h-8 w-20"
            type="number"
            min={-60}
            max={365}
            value={days}
            disabled={readOnly || pending}
            onChange={(e) => setDays(e.target.value)}
            onBlur={() => {
              if (Number(days) !== item.due_offset_days && days !== "") save(item.required, Number(days));
            }}
          />
        </label>
      )}
      {readOnly ? null : (
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await removeTemplateItem(companyId, item.id);
              if (res.ok) toast.success(res.message ?? "Removed");
              else toast.error(res.error);
            })
          }
        >
          Remove
        </Button>
      )}
    </li>
  );
}

export function AddItemForm({ companyId, templateId }: { companyId: string; templateId: string }) {
  const [state, onSubmit, pending] = useFormAction(addItem);
  return (
    <form onSubmit={onSubmit} className="grid gap-3 rounded-md border border-dashed p-3 sm:grid-cols-4">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="templateId" value={templateId} />
      <div className="sm:col-span-4">
        <Field label="New item" htmlFor="item-title">
          <Input id="item-title" name="title" required placeholder="e.g. Issue access card" />
        </Field>
      </div>
      <Field label="Kind" htmlFor="item-kind">
        <NativeSelect id="item-kind" name="kind" defaultValue="task">
          <option value="task">Task (someone marks it done)</option>
          <option value="document">Document to upload</option>
        </NativeSelect>
      </Field>
      <Field label="Who does it" htmlFor="item-owner">
        <NativeSelect id="item-owner" name="owner" defaultValue="admin">
          {Object.entries(OWNER_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Due day" htmlFor="item-due" hint="From the join date">
        <Input id="item-due" name="due_offset_days" type="number" min={-60} max={365} defaultValue={0} required />
      </Field>
      <label className="flex items-center gap-2 self-center text-sm">
        <input type="checkbox" name="required" defaultChecked /> Required
      </label>
      <div className="sm:col-span-4">
        <FormError state={state} />
        <SubmitButton pending={pending} pendingLabel="Adding…" size="sm">
          Add to checklist
        </SubmitButton>
      </div>
    </form>
  );
}

export function LetterTemplateForm({
  companyId,
  template,
  readOnly,
}: {
  companyId: string;
  template: { id: string; kind: string; title: string; body: string };
  readOnly: boolean;
}) {
  const [state, onSubmit, pending] = useFormAction(saveLetter);
  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="id" value={template.id} />
      <h3 className="font-medium capitalize">{template.kind} letter</h3>
      <fieldset disabled={readOnly} className="grid gap-3">
        <Field label="Title" htmlFor={`lt-title-${template.id}`}>
          <Input id={`lt-title-${template.id}`} name="title" defaultValue={template.title} required />
        </Field>
        <Field label="Text" htmlFor={`lt-body-${template.id}`}>
          <Textarea
            id={`lt-body-${template.id}`}
            name="body"
            rows={14}
            defaultValue={template.body}
            className="font-mono text-xs"
            required
          />
        </Field>
      </fieldset>
      <FormError state={state} />
      {readOnly ? null : (
        <div>
          <SubmitButton pending={pending} pendingLabel="Saving…" size="sm">
            Save template
          </SubmitButton>
        </div>
      )}
    </form>
  );
}

export function PolicyForm({
  companyId,
  policy,
  published,
  readOnly,
}: {
  companyId: string;
  policy: { code: string; title: string; version: number; body: string; active: boolean };
  published: boolean;
  readOnly: boolean;
}) {
  const [state, onSubmit, pending] = useFormAction(savePolicyToast);
  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="code" value={policy.code} />
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{policy.title}</h3>
        <span className="text-xs text-muted-foreground">version {policy.version}</span>
        {policy.active ? (
          <StatusBadge status="verified" label="Published" />
        ) : published ? (
          <StatusBadge status="pending" label="Draft of a new version" />
        ) : (
          <StatusBadge status="pending" label="Draft" />
        )}
      </div>
      <fieldset disabled={readOnly} className="grid gap-3">
        <Field label="Title" htmlFor={`pol-title-${policy.code}`}>
          <Input id={`pol-title-${policy.code}`} name="title" defaultValue={policy.title} required />
        </Field>
        <Field label="Text" htmlFor={`pol-body-${policy.code}`}>
          <Textarea id={`pol-body-${policy.code}`} name="body" rows={8} defaultValue={policy.body} required />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="publish" defaultChecked={policy.active} /> Published (joiners must acknowledge
          it)
        </label>
      </fieldset>
      <FormError state={state} />
      {readOnly ? null : (
        <div>
          <SubmitButton pending={pending} pendingLabel="Saving…" size="sm">
            Save policy
          </SubmitButton>
        </div>
      )}
    </form>
  );
}
