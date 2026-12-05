"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { Field, FormError, SubmitButton, useActionToast, useFormAction } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { addAdjustment, cancelAdjustment } from "@/features/payroll/actions";

export function AdjustmentForm({
  companyId,
  thisMonth,
  people,
}: {
  companyId: string;
  thisMonth: string;
  people: { id: string; label: string }[];
}) {
  const [state, onSubmit, pending] = useFormAction(addAdjustment);
  useActionToast(state);
  return (
    <form onSubmit={onSubmit} className="grid max-w-3xl gap-3 rounded-md border p-4 sm:grid-cols-3">
      <input type="hidden" name="companyId" value={companyId} />
      <Field label="Person" htmlFor="adj-emp">
        <NativeSelect id="adj-emp" name="employeeId" required defaultValue="">
          <option value="">Choose…</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Month paid" htmlFor="adj-month">
        <Input id="adj-month" name="month" type="month" required defaultValue={thisMonth} />
      </Field>
      <Field label="Earning or deduction" htmlFor="adj-side">
        <NativeSelect id="adj-side" name="side" defaultValue="earning">
          <option value="earning">Earning (adds to pay)</option>
          <option value="deduction">Deduction (recovers from pay)</option>
        </NativeSelect>
      </Field>
      <Field label="Name on the payslip" htmlFor="adj-label">
        <Input id="adj-label" name="label" required maxLength={80} placeholder="e.g. Arrears for October" />
      </Field>
      <Field label="Amount" htmlFor="adj-amount">
        <Input id="adj-amount" name="amount" required inputMode="decimal" placeholder="1000" />
      </Field>
      <Field label="Reason" htmlFor="adj-reason">
        <Input id="adj-reason" name="reason" required maxLength={500} />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-3">
        <input type="checkbox" name="counts_as_wage" className="size-4" />
        Counts as wages for PF and ESI (e.g. arrears of basic)
      </label>
      <div className="flex items-center gap-3 sm:col-span-3">
        <SubmitButton pending={pending} pendingLabel="Adding…">
          Add adjustment
        </SubmitButton>
        <FormError state={state} />
      </div>
    </form>
  );
}

export function CancelAdjustment({ companyId, id }: { companyId: string; id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await cancelAdjustment(companyId, id);
          if (res.ok) toast.success(res.message ?? "Cancelled");
          else toast.error(res.error);
        })
      }
    >
      Cancel
    </Button>
  );
}
