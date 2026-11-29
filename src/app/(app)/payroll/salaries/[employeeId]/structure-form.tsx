"use client";

import { Field, FormError, SubmitButton, useActionToast, useFormAction } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { saveStructure } from "@/features/payroll/actions";

export function StructureForm({
  companyId,
  employeeId,
  today,
  joinDate,
  components,
  defaults,
}: {
  companyId: string;
  employeeId: string;
  today: string;
  joinDate: string;
  components: { id: string; name: string; type: string; countsAsWage: boolean }[];
  defaults: {
    amounts: Record<string, string>;
    pf_applicable: boolean;
    eps_eligible: boolean;
    esi_applicable: boolean;
    pf_full_wages: boolean;
    pt_category: string;
    monthly_tds: string;
  };
}) {
  const [state, onSubmit, pending] = useFormAction(saveStructure);
  useActionToast(state);
  const check = (name: string, label: string, on: boolean) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={on} className="size-4" />
      {label}
    </label>
  );
  return (
    <form onSubmit={onSubmit} className="grid max-w-3xl gap-4 rounded-md border p-4">
      <h2 className="text-lg font-semibold">New salary</h2>
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="employeeId" value={employeeId} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Effective from" htmlFor="st-from" hint="A month started mid-way is split by days.">
          <Input
            id="st-from"
            name="effectiveFrom"
            type="date"
            required
            min={joinDate}
            defaultValue={today.slice(0, 8) + "01"}
          />
        </Field>
        {components.map((c) => (
          <Field
            key={c.id}
            label={`${c.name} (monthly)`}
            htmlFor={`st-${c.id}`}
            hint={c.type === "deduction" ? "Deduction" : c.countsAsWage ? "Counts as wages" : undefined}
          >
            <Input
              id={`st-${c.id}`}
              name={`comp:${c.id}`}
              inputMode="decimal"
              defaultValue={defaults.amounts[c.id] ?? ""}
              placeholder="0"
            />
          </Field>
        ))}
      </div>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-medium">Statutory</legend>
        {check("pf_applicable", "Provident fund applies", defaults.pf_applicable)}
        {check("eps_eligible", "Eligible for pension (EPS)", defaults.eps_eligible)}
        {check("pf_full_wages", "PF on full wages (above the ceiling)", defaults.pf_full_wages)}
        {check("esi_applicable", "ESI applies when wages are within the limit", defaults.esi_applicable)}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Professional tax" htmlFor="st-pt">
          <NativeSelect id="st-pt" name="pt_category" defaultValue={defaults.pt_category}>
            <option value="standard">Standard slab</option>
            <option value="women">Women&apos;s slab (where the state has one)</option>
            <option value="exempt">Exempt</option>
          </NativeSelect>
        </Field>
        <Field label="TDS each month" htmlFor="st-tds" hint="Entered by you; the app does not compute income tax.">
          <Input id="st-tds" name="monthly_tds" inputMode="decimal" defaultValue={defaults.monthly_tds} />
        </Field>
        <Field label="Note (optional)" htmlFor="st-note">
          <Input id="st-note" name="note" maxLength={500} placeholder="e.g. Annual revision" />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending} pendingLabel="Saving…">
          Save salary
        </SubmitButton>
        <FormError state={state} />
      </div>
    </form>
  );
}
