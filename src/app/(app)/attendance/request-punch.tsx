"use client";

import { Field, FormError, SubmitButton, useActionToast, useFormAction } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { requestPunch } from "@/features/attendance/actions";

export function RequestPunch({ companyId, today }: { companyId: string; today: string }) {
  const [state, onSubmit, pending] = useFormAction(requestPunch);
  useActionToast(state);
  return (
    <form onSubmit={onSubmit} className="grid max-w-2xl gap-3 rounded-md border p-4 sm:grid-cols-4">
      <input type="hidden" name="companyId" value={companyId} />
      <Field label="Date" htmlFor="rp-date">
        <Input id="rp-date" name="date" type="date" max={today} required defaultValue={today} />
      </Field>
      <Field label="Time" htmlFor="rp-time">
        <Input id="rp-time" name="time" type="time" required />
      </Field>
      <Field label="In or out" htmlFor="rp-dir">
        <NativeSelect id="rp-dir" name="direction" defaultValue="out">
          <option value="in">In</option>
          <option value="out">Out</option>
        </NativeSelect>
      </Field>
      <div className="sm:col-span-4">
        <Field label="Reason" htmlFor="rp-reason">
          <Input
            id="rp-reason"
            name="reason"
            required
            minLength={5}
            maxLength={500}
            placeholder="e.g. Forgot to punch out"
          />
        </Field>
      </div>
      <div className="flex items-center gap-3 sm:col-span-4">
        <SubmitButton pending={pending} pendingLabel="Sending…">
          Ask an admin to add it
        </SubmitButton>
        <FormError state={state} />
      </div>
    </form>
  );
}
