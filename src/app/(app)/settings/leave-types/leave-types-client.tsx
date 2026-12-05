"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { Field, FormError, SubmitButton, useActionToast } from "@/components/shared/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { saveLeaveType, setLeaveYearStart } from "@/features/leave/actions";

export interface LeaveType {
  id: string;
  name: string;
  code: string;
  paid: boolean;
  annual_quota: number;
  accrual: "yearly" | "monthly";
  carry_forward_max: number;
  allow_half_day: boolean;
  allow_negative: boolean;
  count_non_working_days: boolean;
  active: boolean;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function LeaveYearStart({
  companyId,
  month,
  locked,
  readOnly,
}: {
  companyId: string;
  month: number;
  locked: boolean;
  readOnly: boolean;
}) {
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Leave year</CardTitle>
        <CardDescription>
          {locked
            ? "The leave year cannot change once leave has been recorded."
            : "Balances run for twelve months from this month. Choose it before recording any leave."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <NativeSelect
          aria-label="Leave year starts in"
          className="max-w-xs"
          defaultValue={month}
          disabled={locked || readOnly || pending}
          onChange={(e) => {
            const m = Number(e.target.value);
            start(async () => {
              const res = await setLeaveYearStart(companyId, m);
              if (res.ok) toast.success(res.message ?? "Saved");
              else toast.error(res.error);
            });
          }}
        >
          {MONTHS.map((name, i) => (
            <option key={name} value={i + 1}>
              Starts in {name}
            </option>
          ))}
        </NativeSelect>
      </CardContent>
    </Card>
  );
}

function Check({
  name,
  label,
  defaultChecked,
  hint,
}: {
  name: string;
  label: string;
  defaultChecked: boolean;
  hint?: string;
}) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5" />
      <span>
        {label}
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );
}

function TypeForm({ companyId, type, onDone }: { companyId: string; type?: LeaveType; onDone?: () => void }) {
  const [state, action] = useActionState(saveLeaveType, null);
  useActionToast(state?.ok ? state : null);
  useEffect(() => {
    if (state?.ok) onDone?.();
  }, [state, onDone]);
  const k = type?.id ?? "new";
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="id" value={type?.id ?? ""} />
      <Field label="Name" htmlFor={`lt-name-${k}`}>
        <Input id={`lt-name-${k}`} name="name" defaultValue={type?.name} required />
      </Field>
      <Field label="Code" htmlFor={`lt-code-${k}`} hint={type ? "Codes cannot change." : "e.g. CL, EL, SL"}>
        <Input id={`lt-code-${k}`} name="code" defaultValue={type?.code} required readOnly={!!type} maxLength={10} />
      </Field>
      <Field label="Days per year" htmlFor={`lt-quota-${k}`}>
        <Input
          id={`lt-quota-${k}`}
          name="annual_quota"
          type="number"
          step="0.5"
          min="0"
          max="365"
          defaultValue={type?.annual_quota ?? 12}
          required
        />
      </Field>
      <Field label="Credited" htmlFor={`lt-accrual-${k}`}>
        <NativeSelect id={`lt-accrual-${k}`} name="accrual" defaultValue={type?.accrual ?? "yearly"}>
          <option value="yearly">At the start of the leave year</option>
          <option value="monthly">Monthly (a twelfth each month)</option>
        </NativeSelect>
      </Field>
      <Field label="Carry forward up to" htmlFor={`lt-carry-${k}`} hint="Days kept at year end; the rest lapses.">
        <Input
          id={`lt-carry-${k}`}
          name="carry_forward_max"
          type="number"
          step="0.5"
          min="0"
          max="365"
          defaultValue={type?.carry_forward_max ?? 0}
          required
        />
      </Field>
      <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
        <Check
          name="paid"
          label="Paid"
          defaultChecked={type?.paid ?? true}
          hint="Unpaid leave needs no balance; payroll treats it as loss of pay."
        />
        <Check name="allow_half_day" label="Half days allowed" defaultChecked={type?.allow_half_day ?? true} />
        <Check name="allow_negative" label="May go below zero" defaultChecked={type?.allow_negative ?? false} />
        <Check
          name="count_non_working_days"
          label="Count weekends and holidays inside the dates"
          defaultChecked={type?.count_non_working_days ?? false}
          hint="“Sandwich” rule."
        />
        <Check
          name="active"
          label="Active"
          defaultChecked={type?.active ?? true}
          hint="Inactive types cannot be requested."
        />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <FormError state={state} />
        <div>
          <SubmitButton pendingLabel="Saving…">{type ? "Save" : "Add leave type"}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function LeaveTypes({
  companyId,
  types,
  readOnly,
}: {
  companyId: string;
  types: LeaveType[];
  readOnly: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <>
      {types.map((t) => (
        <Card key={t.id} className={t.active ? undefined : "opacity-70"}>
          <CardHeader className="flex flex-row flex-wrap items-center gap-2">
            <CardTitle className="flex-1">
              {t.name} <span className="font-mono text-sm text-muted-foreground">{t.code}</span>
            </CardTitle>
            {!t.paid ? <Badge variant="outline">Unpaid</Badge> : null}
            {!t.active ? <Badge variant="outline">Inactive</Badge> : null}
            {readOnly ? null : (
              <Button size="sm" variant="ghost" onClick={() => setEditing(editing === t.id ? null : t.id)}>
                {editing === t.id ? "Close" : "Edit"}
              </Button>
            )}
          </CardHeader>
          <CardContent className="grid gap-4">
            <p className="text-sm text-muted-foreground">
              {t.paid
                ? `${t.annual_quota} days a year, credited ${t.accrual === "monthly" ? "monthly" : "yearly"}`
                : "Unpaid"}
              {t.paid ? ` · carry forward up to ${t.carry_forward_max}` : ""}
              {t.allow_half_day ? " · half days" : ""}
              {t.allow_negative ? " · may go negative" : ""}
              {t.count_non_working_days ? " · counts weekends and holidays" : ""}
            </p>
            {editing === t.id ? <TypeForm companyId={companyId} type={t} onDone={() => setEditing(null)} /> : null}
          </CardContent>
        </Card>
      ))}
      {readOnly ? null : (
        <Card>
          <CardHeader>
            <CardTitle>New leave type</CardTitle>
          </CardHeader>
          <CardContent>
            <TypeForm companyId={companyId} />
          </CardContent>
        </Card>
      )}
    </>
  );
}
