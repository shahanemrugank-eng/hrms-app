"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Field, SubmitButton, useFormAction } from "@/components/shared/form";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { addEmployee } from "@/features/people/actions";

/** Defined at module level so React keeps the same inputs (and what was typed) between renders. */
function F({
  name,
  label,
  children,
  hint,
  errors,
}: {
  name: string;
  label: string;
  children: React.ReactNode;
  hint?: string;
  errors: { field: string; message: string }[];
}) {
  return (
    <Field label={label} htmlFor={name} hint={errors.find((e) => e.field === name)?.message ?? hint}>
      {children}
    </Field>
  );
}

export function AddPersonForm({
  companyId,
  departments,
  workWeeks,
  managerCodes,
}: {
  companyId: string;
  departments: string[];
  workWeeks: string[];
  managerCodes: string[];
}) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction(addEmployee);
  const fieldErrors = state?.ok ? state.data.errors : [];
  const err = (f: string) => fieldErrors.find((e) => e.field === f)?.message;

  useEffect(() => {
    if (state?.ok && state.data.errors.length === 0) {
      toast.success(state.message ?? "Added");
      router.push("/people");
    }
    if (state && !state.ok) toast.error(state.error);
  }, [state, router]);

  return (
    <Card className="max-w-2xl">
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="companyId" value={companyId} />
          <F name="email" label="Email" errors={fieldErrors}>
            <Input id="email" name="email" type="email" required aria-invalid={!!err("email")} />
          </F>
          <F name="full_name" label="Full name" errors={fieldErrors}>
            <Input id="full_name" name="full_name" required />
          </F>
          <F name="code" label="Employee code" errors={fieldErrors}>
            <Input id="code" name="code" required aria-invalid={!!err("code")} />
          </F>
          <F name="join_date" label="Join date" errors={fieldErrors}>
            <Input id="join_date" name="join_date" type="date" required aria-invalid={!!err("join_date")} />
          </F>
          <F name="designation" label="Designation" errors={fieldErrors}>
            <Input id="designation" name="designation" />
          </F>
          <F name="department" label="Department" errors={fieldErrors}>
            <NativeSelect id="department" name="department" defaultValue="">
              <option value="">None</option>
              {departments.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </NativeSelect>
          </F>
          <F name="manager_code" label="Manager" errors={fieldErrors}>
            <NativeSelect id="manager_code" name="manager_code" defaultValue="" aria-invalid={!!err("manager_code")}>
              <option value="">No manager</option>
              {managerCodes.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </NativeSelect>
          </F>
          <F name="work_week" label="Work week" errors={fieldErrors}>
            <NativeSelect id="work_week" name="work_week" defaultValue="">
              <option value="">Company default</option>
              {workWeeks.map((w) => (
                <option key={w}>{w}</option>
              ))}
            </NativeSelect>
          </F>
          <F name="work_state" label="Work state" hint="Two letters, e.g. MH" errors={fieldErrors}>
            <Input id="work_state" name="work_state" maxLength={2} aria-invalid={!!err("work_state")} />
          </F>
          {fieldErrors.length ? (
            <ul role="alert" className="text-sm text-destructive sm:col-span-2">
              {fieldErrors.map((e) => (
                <li key={`${e.field}${e.message}`}>{e.message}</li>
              ))}
            </ul>
          ) : null}
          <div className="sm:col-span-2">
            <SubmitButton pending={pending} pendingLabel="Adding…">
              Add and invite
            </SubmitButton>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
