"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { Field, FormError, SubmitButton, useActionToast, useFormAction } from "@/components/shared/form";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { applyLeave, cancelLeave, previewLeave, type LeavePreview } from "@/features/leave/actions";
import { formatDate, formatDateTime } from "@/lib/dates";

/** 1 → "1", 1.5 → "1.5", -2 → "−2". */
export function fmtDays(n: number): string {
  return (n < 0 ? "−" : "") + Math.abs(n).toString();
}

export function BalanceCards({
  balances,
}: {
  balances: {
    leave_type_id: string;
    code: string;
    name: string;
    paid: boolean;
    balance: number;
    pending: number;
    available: number;
  }[];
}) {
  const paid = balances.filter((b) => b.paid);
  if (!paid.length)
    return <EmptyState title="No leave types yet" description="Your administrator has not set up leave." />;
  return (
    <section aria-label="Balances" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {paid.map((b) => (
        <Card key={b.leave_type_id} className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardDescription>{b.name}</CardDescription>
            <CardTitle className="text-3xl tabular-nums" aria-label={`${b.code} available`}>
              {fmtDays(b.available)}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 text-xs text-muted-foreground">
            {b.code} · balance {fmtDays(b.balance)}
            {b.pending ? ` · ${fmtDays(b.pending)} pending` : ""}
          </CardContent>
        </Card>
      ))}
    </section>
  );
}

export function ApplyLeaveForm({
  companyId,
  types,
  today,
}: {
  companyId: string;
  types: { id: string; code: string; name: string; paid: boolean; allow_half_day: boolean }[];
  today: string;
}) {
  const [state, onSubmit, pending] = useFormAction(applyLeave);
  useActionToast(state?.ok ? state : null);
  const [v, setV] = useState({
    leaveTypeId: types[0]?.id ?? "",
    from: today,
    to: today,
    fromHalf: "full",
    toHalf: "full",
  });
  const [preview, setPreview] = useState<{ data?: LeavePreview; error?: string } | null>(null);
  const [loading, startPreview] = useTransition();
  const type = types.find((t) => t.id === v.leaveTypeId);

  useEffect(() => {
    if (!v.leaveTypeId || !v.from || !v.to) return;
    const timer = setTimeout(() => {
      startPreview(async () => {
        const res = await previewLeave({
          companyId,
          leaveTypeId: v.leaveTypeId,
          from: v.from,
          to: v.to,
          fromHalf: v.fromHalf as "full" | "second",
          toHalf: v.toHalf as "full" | "first",
          reason: "",
        });
        setPreview(res.ok ? { data: res.data } : { error: res.error });
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [companyId, v]);

  useEffect(() => {
    if (state?.ok) setV((x) => ({ ...x, fromHalf: "full", toHalf: "full" }));
  }, [state]);

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setV((x) => ({
      ...x,
      [k]: e.target.value,
      ...(k === "from" && e.target.value > x.to ? { to: e.target.value } : {}),
    }));
  const short = preview?.data?.byYear.filter((y) => y.available !== null && y.available < y.needed) ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Apply for leave</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-[1fr_18rem]">
          <div className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="companyId" value={companyId} />
            <Field label="Leave type" htmlFor="leaveTypeId">
              <NativeSelect id="leaveTypeId" name="leaveTypeId" value={v.leaveTypeId} onChange={set("leaveTypeId")}>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <div />
            <Field label="From" htmlFor="from">
              <Input id="from" name="from" type="date" value={v.from} onChange={set("from")} required />
            </Field>
            <Field label="To" htmlFor="to">
              <Input id="to" name="to" type="date" value={v.to} min={v.from} onChange={set("to")} required />
            </Field>
            {type?.allow_half_day ? (
              <>
                <Field label="First day" htmlFor="fromHalf">
                  <NativeSelect id="fromHalf" name="fromHalf" value={v.fromHalf} onChange={set("fromHalf")}>
                    <option value="full">Full day</option>
                    <option value="second">Second half only</option>
                  </NativeSelect>
                </Field>
                <Field label="Last day" htmlFor="toHalf">
                  <NativeSelect id="toHalf" name="toHalf" value={v.toHalf} onChange={set("toHalf")}>
                    <option value="full">Full day</option>
                    <option value="first">First half only</option>
                  </NativeSelect>
                </Field>
              </>
            ) : (
              <>
                <input type="hidden" name="fromHalf" value="full" />
                <input type="hidden" name="toHalf" value="full" />
              </>
            )}
            <div className="sm:col-span-2">
              <Field label="Reason (optional)" htmlFor="reason">
                <Textarea id="reason" name="reason" rows={2} maxLength={1000} />
              </Field>
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <FormError state={state} />
              <div>
                <SubmitButton pending={pending} pendingLabel="Sending…" disabled={!!preview?.error || short.length > 0}>
                  Request leave
                </SubmitButton>
              </div>
            </div>
          </div>

          <aside
            aria-label="What this request counts"
            aria-live="polite"
            className="rounded-md border bg-muted/30 p-4 text-sm"
          >
            {loading && !preview ? <Loader2 className="size-4 animate-spin" aria-label="Calculating" /> : null}
            {preview?.error ? <p className="text-destructive">{preview.error}</p> : null}
            {preview?.data ? (
              <div className="grid gap-3">
                <p>
                  <span className="text-2xl font-semibold tabular-nums" data-testid="days-counted">
                    {fmtDays(preview.data.total)}
                  </span>{" "}
                  day{preview.data.total === 1 ? "" : "s"} counted
                </p>
                {preview.data.byYear.map((y) =>
                  y.available === null ? (
                    <p key={y.year} className="text-muted-foreground">
                      Unpaid: no balance needed.
                    </p>
                  ) : (
                    <p key={y.year} className={y.available < y.needed ? "text-destructive" : "text-muted-foreground"}>
                      {preview.data!.byYear.length > 1 ? `${y.year}: ` : ""}
                      {fmtDays(y.available)} available → {fmtDays(y.available - y.needed)} after
                    </p>
                  ),
                )}
                <div>
                  <p className="font-medium">Teammates off</p>
                  {preview.data.teammatesOff.length ? (
                    <ul className="text-muted-foreground">
                      {[...new Set(preview.data.teammatesOff.map((t) => t.name))].map((name) => (
                        <li key={name}>
                          {name} ·{" "}
                          {preview
                            .data!.teammatesOff.filter((t) => t.name === name)
                            .map((t) => formatDate(t.day).replace(/ \d{4}$/, ""))
                            .join(", ")}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">Nobody</p>
                  )}
                </div>
              </div>
            ) : null}
          </aside>
        </form>
      </CardContent>
    </Card>
  );
}

export interface MyRequest {
  id: string;
  from_date: string;
  to_date: string;
  from_half: string;
  to_half: string;
  days: number;
  status: string;
  reason: string | null;
  decision_note: string | null;
  code: string;
}

export function MyRequests({
  companyId,
  requests,
  today,
  readOnly,
}: {
  companyId: string;
  requests: MyRequest[];
  today: string;
  readOnly: boolean;
}) {
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  if (!requests.length) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">My requests</h2>
      <ul className="divide-y rounded-md border">
        {requests.map((r) => {
          const cancellable =
            !readOnly && (r.status === "submitted" || (r.status === "approved" && r.from_date > today));
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <span className="w-12 font-mono text-xs">{r.code}</span>
              <span className="min-w-0 flex-1">
                {formatDate(r.from_date)}
                {r.to_date !== r.from_date ? ` – ${formatDate(r.to_date)}` : ""}
                <span className="text-muted-foreground"> · {fmtDays(r.days)} day(s)</span>
                {r.decision_note ? (
                  <span className="block text-xs text-muted-foreground">“{r.decision_note}”</span>
                ) : null}
              </span>
              <StatusBadge status={r.status} label={r.status === "submitted" ? "Pending" : undefined} />
              {cancellable ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={async () => {
                    if (
                      !(await confirm({
                        title: "Cancel this leave?",
                        confirmLabel: "Cancel leave",
                        cancelLabel: "Keep",
                      }))
                    )
                      return;
                    start(async () => {
                      const res = await cancelLeave(companyId, r.id);
                      if (res.ok) toast.success(res.message ?? "Cancelled");
                      else toast.error(res.error);
                    });
                  }}
                >
                  Cancel
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const KIND_LABELS: Record<string, string> = {
  opening: "Opening (pro-rated)",
  accrual: "Credited",
  debit: "Leave taken",
  reversal: "Leave cancelled",
  carry_forward: "Carried forward",
  lapse: "Lapsed",
  adjustment: "Adjustment",
};

export function LedgerHistory({
  rows,
  timezone,
}: {
  rows: {
    id: number;
    leave_year: number;
    delta: number;
    kind: string;
    note: string | null;
    created_at: string;
    code: string;
  }[];
  timezone: string;
}) {
  if (!rows.length) return null;
  return (
    <details className="rounded-md border">
      <summary className="cursor-pointer p-3 text-sm font-medium">Balance history</summary>
      <ul className="divide-y border-t text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
            <span className="w-12 font-mono text-xs">{r.code}</span>
            <span className="min-w-0 flex-1">
              {KIND_LABELS[r.kind] ?? r.kind}
              {r.note ? <span className="text-muted-foreground"> · {r.note}</span> : null}
              <span className="block text-xs text-muted-foreground">
                Leave year {r.leave_year} · {formatDateTime(new Date(r.created_at), timezone)}
              </span>
            </span>
            <span className={`tabular-nums font-medium ${r.delta < 0 ? "text-destructive" : ""}`}>
              {r.delta > 0 ? "+" : ""}
              {fmtDays(r.delta)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
