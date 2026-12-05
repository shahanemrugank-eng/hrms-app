"use client";

import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormError, SubmitButton } from "@/components/shared/form";
import { EmptyState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { formatMinutes } from "@/features/time/duration";
import { confirmAbsence, revokeAbsence } from "@/features/time/actions";
import type { ActionResult } from "@/lib/action";
import { formatDate } from "@/lib/dates";

function ConfirmForm({
  companyId,
  employeeId,
  day,
  onDone,
}: {
  companyId: string;
  employeeId: string;
  day: string;
  onDone: () => void;
}) {
  // Toast as soon as the action returns: the refreshed list removes this row (and this form) right after.
  const [state, action] = useActionState(async (prev: ActionResult | null, form: FormData) => {
    const res = await confirmAbsence(prev, form);
    if (res.ok) {
      toast.success(res.message ?? "Absence confirmed");
      onDone();
    }
    return res;
  }, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="employeeId" value={employeeId} />
      <input type="hidden" name="date" value={day} />
      <NativeSelect name="fraction" aria-label="Full or half day" className="h-8 w-28" defaultValue="1">
        <option value="1">Full day</option>
        <option value="0.5">Half day</option>
      </NativeSelect>
      <Input
        name="reason"
        aria-label="Reason"
        placeholder="Reason (required)"
        required
        minLength={3}
        className="h-8 w-56"
      />
      <SubmitButton size="sm" variant="destructive" pendingLabel="Saving…">
        Confirm absence
      </SubmitButton>
      <FormError state={state} />
    </form>
  );
}

export function MissingDays({
  companyId,
  canConfirm,
  rows,
}: {
  companyId: string;
  canConfirm: boolean;
  rows: { employeeId: string; name: string; day: string; expected: number }[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="grid gap-3">
      <div>
        <h2 className="text-lg font-semibold">Missing days (last 14 days)</h2>
        <p className="text-sm text-muted-foreground">
          Working days with no time logged. A missing day is never an absence by itself
          {canConfirm ? ": confirm one only after checking with the person." : "; an admin decides."}
        </p>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No missing days" />
      ) : (
        <ul className="divide-y rounded-md border">
          {rows.map((r) => {
            const k = `${r.employeeId}|${r.day}`;
            return (
              <li key={k} className="grid gap-2 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-medium">{r.name}</span>
                  <span className="text-muted-foreground">
                    {formatDate(r.day)} · {formatMinutes(r.expected)} expected
                  </span>
                  {canConfirm ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      onClick={() => setOpen(open === k ? null : k)}
                    >
                      {open === k ? "Cancel" : "Mark absent…"}
                    </Button>
                  ) : null}
                </div>
                {open === k ? (
                  <ConfirmForm
                    companyId={companyId}
                    employeeId={r.employeeId}
                    day={r.day}
                    onDone={() => setOpen(null)}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function RecentAbsences({
  companyId,
  canRevoke,
  rows,
}: {
  companyId: string;
  canRevoke: boolean;
  rows: { id: string; name: string; date: string; fraction: number; reason: string; revoked_at: string | null }[];
}) {
  const [pending, start] = useTransition();
  if (!rows.length) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">Absences (last 60 days)</h2>
      <ul className="divide-y rounded-md border">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <span className="font-medium">{a.name}</span>
            <span>{formatDate(a.date)}</span>
            <span className="text-muted-foreground">
              {a.fraction === 0.5 ? "Half day" : "Full day"} · {a.reason}
            </span>
            {a.revoked_at ? <Badge variant="outline">Revoked</Badge> : null}
            {canRevoke && !a.revoked_at ? (
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                disabled={pending}
                onClick={() => {
                  const reason = window.prompt("Why revoke this absence?") ?? "";
                  if (!reason.trim()) return;
                  start(async () => {
                    const res = await revokeAbsence(companyId, a.id, reason);
                    if (res.ok) toast.success(res.message ?? "Revoked");
                    else toast.error(res.error);
                  });
                }}
              >
                Revoke
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
