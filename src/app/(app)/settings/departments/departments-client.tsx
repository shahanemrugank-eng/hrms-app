"use client";

import { useActionState, useTransition } from "react";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { FormError, SubmitButton, useActionToast } from "@/components/shared/form";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createDepartment, deleteDepartment, renameDepartment } from "@/features/people/actions";

export function DepartmentList({
  companyId,
  departments,
  readOnly,
}: {
  companyId: string;
  departments: { id: string; name: string; people: number }[];
  readOnly: boolean;
}) {
  const [state, action] = useActionState(createDepartment, null);
  useActionToast(state?.ok ? state : null);
  const [pending, start] = useTransition();
  const confirm = useConfirm();

  return (
    <div className="grid max-w-xl gap-6">
      {readOnly ? null : (
        <form action={action} className="flex gap-2">
          <input type="hidden" name="companyId" value={companyId} />
          <Input name="name" placeholder="New department" aria-label="New department name" required />
          <SubmitButton>Add</SubmitButton>
        </form>
      )}
      <FormError state={state} />
      {departments.length === 0 ? (
        <EmptyState title="No departments yet" />
      ) : (
        <ul className="divide-y rounded-md border">
          {departments.map((d) => (
            <li key={d.id} className="flex items-center gap-3 p-3 text-sm">
              {readOnly ? (
                <span className="flex-1 font-medium">{d.name}</span>
              ) : (
                <Input
                  defaultValue={d.name}
                  aria-label={`Name of ${d.name}`}
                  className="h-8 flex-1"
                  onBlur={(e) => {
                    const name = e.currentTarget.value.trim();
                    if (name && name !== d.name)
                      start(async () => {
                        const res = await renameDepartment(companyId, d.id, name);
                        if (res.ok) toast.success("Renamed");
                        else toast.error(res.error);
                      });
                  }}
                />
              )}
              <span className="w-20 text-right text-muted-foreground">{d.people} people</span>
              {readOnly ? null : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending || d.people > 0}
                  title={d.people > 0 ? "Move people out first" : undefined}
                  onClick={async () => {
                    if (!(await confirm({ title: `Remove ${d.name}?`, destructive: true, confirmLabel: "Remove" })))
                      return;
                    start(async () => {
                      const res = await deleteDepartment(companyId, d.id);
                      if (res.ok) toast.success(res.message ?? "Removed");
                      else toast.error(res.error);
                    });
                  }}
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
