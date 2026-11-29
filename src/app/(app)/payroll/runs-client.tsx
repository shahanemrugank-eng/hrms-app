"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { Field, FormError, SubmitButton, useFormAction } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { createRun } from "@/features/payroll/actions";

export function NewRun({ companyId, thisMonth }: { companyId: string; thisMonth: string }) {
  const [state, onSubmit, pending] = useFormAction(createRun);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok && state.data) router.push(`/payroll/runs/${state.data}`);
  }, [state, router]);
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3 rounded-md border p-4">
      <input type="hidden" name="companyId" value={companyId} />
      <Field label="Month" htmlFor="run-month">
        <Input
          id="run-month"
          name="month"
          type="month"
          required
          max={thisMonth}
          defaultValue={thisMonth}
          className="w-44"
        />
      </Field>
      <Field label="Kind" htmlFor="run-kind">
        <NativeSelect id="run-kind" name="kind" defaultValue="regular" className="w-56">
          <option value="regular">Regular (salaries)</option>
          <option value="off_cycle">Off-cycle (adjustments only)</option>
        </NativeSelect>
      </Field>
      <SubmitButton pending={pending} pendingLabel="Starting…">
        Start payroll
      </SubmitButton>
      <FormError state={state} />
    </form>
  );
}
