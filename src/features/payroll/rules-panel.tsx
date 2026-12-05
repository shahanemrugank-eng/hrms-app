"use client";

import { useState } from "react";

import { Field, FormError, SubmitButton, useActionToast, useFormAction } from "@/components/shared/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

import { saveRule, verifyRule } from "./actions";

export interface RuleView {
  id: string;
  scope: "platform" | "company";
  type: string;
  state: string | null;
  effectiveFrom: string;
  effectiveLabel: string;
  values: unknown;
  verifiedBy: string | null;
  verifiedOn: string | null;
  canVerify: boolean;
}

const TYPE_LABEL: Record<string, string> = {
  wage_rule: "Wage rule (50%)",
  pf: "Provident fund",
  esi: "ESI",
  pt: "Professional tax",
};

function VerifyForm({ ruleId, today, onDone }: { ruleId: string; today: string; onDone: () => void }) {
  const [state, onSubmit, pending] = useFormAction(
    async (prev: Awaited<ReturnType<typeof verifyRule>> | null, form: FormData) => {
      const res = await verifyRule(prev, form);
      if (res.ok) onDone();
      return res;
    },
  );
  useActionToast(state);
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="ruleId" value={ruleId} />
      <Field label="Checked by" htmlFor={`vb-${ruleId}`}>
        <Input id={`vb-${ruleId}`} name="verifiedBy" required placeholder="Accountant's name" className="h-8 w-48" />
      </Field>
      <Field label="On" htmlFor={`vo-${ruleId}`}>
        <Input
          id={`vo-${ruleId}`}
          name="verifiedOn"
          type="date"
          required
          max={today}
          defaultValue={today}
          className="h-8 w-40"
        />
      </Field>
      <Field label="Note" htmlFor={`vn-${ruleId}`}>
        <Input id={`vn-${ruleId}`} name="note" maxLength={500} className="h-8 w-56" placeholder="Source checked" />
      </Field>
      <SubmitButton size="sm" pending={pending} pendingLabel="Saving…">
        Record verification
      </SubmitButton>
      <FormError state={state} />
    </form>
  );
}

function AddRule({ companyId, rules }: { companyId: string | null; rules: RuleView[] }) {
  const [type, setType] = useState("pf");
  const latest = [...rules].reverse().find((r) => r.type === type);
  const [state, onSubmit, pending] = useFormAction(saveRule);
  useActionToast(state);
  return (
    <form onSubmit={onSubmit} className="grid max-w-3xl gap-3 rounded-md border p-4 sm:grid-cols-3">
      <input type="hidden" name="companyId" value={companyId ?? ""} />
      <Field label="Rule" htmlFor="rule-type">
        <NativeSelect id="rule-type" name="type" value={type} onChange={(e) => setType(e.target.value)}>
          {Object.entries(TYPE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="State (professional tax only)" htmlFor="rule-state">
        <Input id="rule-state" name="state" maxLength={2} placeholder="MH" disabled={type !== "pt"} />
      </Field>
      <Field label="Effective from" htmlFor="rule-from">
        <Input id="rule-from" name="effectiveFrom" type="date" required />
      </Field>
      <div className="sm:col-span-3">
        <Field
          label="Values (JSON)"
          htmlFor="rule-values"
          hint="Start from the current values; a new rule is unverified until checked."
        >
          <Textarea
            key={type}
            id="rule-values"
            name="values"
            rows={5}
            className="font-mono text-xs"
            defaultValue={latest ? JSON.stringify(latest.values, null, 1) : ""}
          />
        </Field>
      </div>
      <div className="flex items-center gap-3 sm:col-span-3">
        <SubmitButton pending={pending} pendingLabel="Saving…">
          {companyId ? "Add company rule" : "Add default rule"}
        </SubmitButton>
        <FormError state={state} />
      </div>
    </form>
  );
}

export function RulesPanel({
  rules,
  today,
  canAdd,
  companyId,
}: {
  rules: RuleView[];
  today: string;
  canAdd: boolean;
  companyId: string | null;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <div className="grid gap-3">
      <ul className="max-w-4xl divide-y rounded-md border text-sm">
        {rules.map((r) => (
          <li key={r.id} className="grid gap-2 p-3" data-testid="statutory-rule">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-medium">
                {TYPE_LABEL[r.type] ?? r.type}
                {r.state ? ` · ${r.state}` : ""}
              </span>
              <span className="text-muted-foreground">from {r.effectiveLabel}</span>
              <Badge variant="outline">{r.scope === "platform" ? "Default" : "This company"}</Badge>
              {r.verifiedOn ? (
                <Badge variant="secondary">
                  Verified by {r.verifiedBy} on {r.verifiedOn}
                </Badge>
              ) : (
                <Badge variant="destructive">Unverified</Badge>
              )}
              {!r.verifiedOn && r.canVerify ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => setOpen(open === r.id ? null : r.id)}
                >
                  {open === r.id ? "Cancel" : "Record verification…"}
                </Button>
              ) : null}
            </div>
            <code className="block overflow-x-auto whitespace-pre rounded bg-muted/50 p-2 text-xs">
              {JSON.stringify(r.values)}
            </code>
            {open === r.id ? <VerifyForm ruleId={r.id} today={today} onDone={() => setOpen(null)} /> : null}
          </li>
        ))}
      </ul>
      {canAdd ? (
        adding ? (
          <AddRule companyId={companyId} rules={rules} />
        ) : (
          <div>
            <Button variant="outline" onClick={() => setAdding(true)}>
              {companyId ? "Add a company rule" : "Add a default rule"}
            </Button>
          </div>
        )
      ) : null}
    </div>
  );
}
