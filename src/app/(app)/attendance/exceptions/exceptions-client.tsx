"use client";

import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormError, SubmitButton } from "@/components/shared/form";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { addManualPunch, decidePunchRequest, recalculate, reviewDay, voidPunch } from "@/features/attendance/actions";
import { formatMinutes } from "@/features/time/duration";
import type { ActionResult } from "@/lib/action";

interface Row {
  id: string;
  employeeId: string;
  name: string;
  date: string;
  dateLabel: string;
  status: string;
  firstIn: string | null;
  lastOut: string | null;
  worked: number;
  punches: { id: string; label: string; voided: boolean }[];
}

/** Toast as soon as the action returns: the refreshed list may remove this row (and this form) right after. */
function useToastingAction(
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>,
  onDone: () => void,
) {
  return useActionState(async (prev: ActionResult | null, form: FormData) => {
    const res = await action(prev, form);
    if (res.ok) {
      toast.success(res.message ?? "Saved");
      onDone();
    }
    return res;
  }, null);
}

function ReviewForm({ companyId, row, onDone }: { companyId: string; row: Row; onDone: () => void }) {
  const [state, action] = useToastingAction(reviewDay, onDone);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="dayId" value={row.id} />
      <NativeSelect name="absence" aria-label="Outcome" className="h-8 w-56" defaultValue="">
        <option value="">No absence (e.g. on duty elsewhere)</option>
        <option value="0.5">Confirm half-day absence</option>
        <option value="1">Confirm full-day absence</option>
      </NativeSelect>
      <Input name="note" aria-label="Note" placeholder="Note (required)" required minLength={3} className="h-8 w-64" />
      <SubmitButton size="sm" pendingLabel="Saving…">
        Mark reviewed
      </SubmitButton>
      <FormError state={state} />
    </form>
  );
}

function AddPunchForm({ companyId, row, onDone }: { companyId: string; row: Row; onDone: () => void }) {
  const [state, action] = useToastingAction(addManualPunch, onDone);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="employeeId" value={row.employeeId} />
      <input type="hidden" name="date" value={row.date} />
      <Input name="time" type="time" aria-label="Time" required className="h-8 w-28" />
      <NativeSelect name="direction" aria-label="In or out" className="h-8 w-24" defaultValue="out">
        <option value="in">In</option>
        <option value="out">Out</option>
      </NativeSelect>
      <Input
        name="reason"
        aria-label="Reason"
        placeholder="Reason (required)"
        required
        minLength={5}
        className="h-8 w-64"
      />
      <SubmitButton size="sm" pendingLabel="Adding…">
        Add punch
      </SubmitButton>
      <FormError state={state} />
    </form>
  );
}

export function ExceptionList({ companyId, canWrite, rows }: { companyId: string; canWrite: boolean; rows: Row[] }) {
  const [open, setOpen] = useState<{ id: string; kind: "review" | "punch" } | null>(null);
  const [pending, start] = useTransition();
  return (
    <ul className="divide-y rounded-md border">
      {rows.map((r) => (
        <li key={r.id} className="grid gap-2 p-3 text-sm" data-testid="exception-row">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium">{r.name}</span>
            <span>{r.dateLabel}</span>
            <StatusBadge status={r.status} />
            <span className="text-muted-foreground tabular-nums">
              {r.firstIn ?? "—"} – {r.lastOut ?? "—"}
              {r.worked ? ` · ${formatMinutes(r.worked)}` : ""}
            </span>
            <span className="flex flex-wrap gap-1 text-xs">
              {r.punches.map((p) => (
                <span key={p.id} className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5">
                  <span className={p.voided ? "line-through" : undefined}>{p.label}</span>
                  {canWrite && !p.voided ? (
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-destructive"
                      aria-label={`Void punch ${p.label}`}
                      disabled={pending}
                      onClick={() => {
                        const reason = window.prompt("Why void this punch?") ?? "";
                        if (!reason.trim()) return;
                        start(async () => {
                          const res = await voidPunch(companyId, p.id, reason);
                          if (res.ok) toast.success(res.message ?? "Voided");
                          else toast.error(res.error);
                        });
                      }}
                    >
                      ×
                    </button>
                  ) : null}
                </span>
              ))}
            </span>
            {canWrite ? (
              <span className="ml-auto flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setOpen(open?.id === r.id && open.kind === "punch" ? null : { id: r.id, kind: "punch" })
                  }
                >
                  Add punch…
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setOpen(open?.id === r.id && open.kind === "review" ? null : { id: r.id, kind: "review" })
                  }
                >
                  Review…
                </Button>
              </span>
            ) : null}
          </div>
          {open?.id === r.id && open.kind === "review" ? (
            <ReviewForm companyId={companyId} row={r} onDone={() => setOpen(null)} />
          ) : null}
          {open?.id === r.id && open.kind === "punch" ? (
            <AddPunchForm companyId={companyId} row={r} onDone={() => setOpen(null)} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function PunchRequests({
  companyId,
  canWrite,
  rows,
}: {
  companyId: string;
  canWrite: boolean;
  rows: { id: string; name: string; when: string; direction: string; reason: string }[];
}) {
  const [pending, start] = useTransition();
  const decide = (id: string, approve: boolean) => {
    const note = approve ? "" : (window.prompt("Why decline it?") ?? "");
    if (!approve && !note.trim()) return;
    start(async () => {
      const res = await decidePunchRequest(companyId, id, approve, note);
      if (res.ok) toast.success(res.message ?? "Done");
      else toast.error(res.error);
    });
  };
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">Missed-punch requests</h2>
      <ul className="max-w-3xl divide-y rounded-md border text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 p-3">
            <span className="font-medium">{r.name}</span>
            <span>
              {r.when} · {r.direction}
            </span>
            <span className="text-muted-foreground">{r.reason}</span>
            {canWrite ? (
              <span className="ml-auto flex gap-1">
                <Button size="sm" disabled={pending} onClick={() => decide(r.id, true)}>
                  Add punch
                </Button>
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => decide(r.id, false)}>
                  Decline
                </Button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Recalculate({ companyId, from, to }: { companyId: string; from: string; to: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await recalculate(companyId, from, to);
          if (res.ok) toast.success(res.message ?? "Recalculated");
          else toast.error(res.error);
        })
      }
    >
      {pending ? "Recalculating…" : "Recalculate last 31 days"}
    </Button>
  );
}
