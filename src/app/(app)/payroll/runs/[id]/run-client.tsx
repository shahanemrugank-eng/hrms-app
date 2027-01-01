"use client";

import { Fragment, useState, useTransition } from "react";
import { toast } from "sonner";

import { downloadText } from "@/components/shared/download";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { advanceRun, computePayroll, exportRun, markPaid, reopenRun } from "@/features/payroll/actions";
import { inr } from "@/features/payroll/format";
import type { ActionResult } from "@/lib/action";
import { money } from "@/lib/money";

export function RunActions({
  companyId,
  runId,
  status,
  canWrite,
  hasItems,
  blocked,
  unverified,
  negative,
  today,
  secondApprover,
}: {
  companyId: string;
  runId: string;
  status: string;
  canWrite: boolean;
  hasItems: boolean;
  blocked: boolean;
  unverified: number;
  negative: number;
  today: string;
  secondApprover: boolean;
}) {
  const [pending, start] = useTransition();
  const [paidOn, setPaidOn] = useState(today);
  const run = (fn: () => Promise<ActionResult<unknown>>) =>
    start(async () => {
      const res = await fn();
      if (res.ok) toast.success(res.message ?? "Done");
      else toast.error(res.error);
    });
  const download = (kind: "bank" | "register" | "pf" | "esi") =>
    start(async () => {
      const res = await exportRun(companyId, runId, kind);
      if (res.ok) downloadText(res.data!.csv, res.data!.fileName);
      else toast.error(res.error);
    });
  const open = ["draft", "computed", "reviewed"].includes(status);
  const approved = ["approved", "paid", "locked"].includes(status);

  return (
    <section className="grid gap-3" aria-label="Payroll actions">
      {canWrite ? (
        <div className="flex flex-wrap items-center gap-2">
          {open ? (
            <Button disabled={pending || blocked} onClick={() => run(() => computePayroll(companyId, runId))}>
              {status === "draft" ? "Compute" : "Recompute"}
            </Button>
          ) : null}
          {status === "computed" ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => run(() => advanceRun(companyId, runId, "review"))}
            >
              Mark reviewed
            </Button>
          ) : null}
          {status === "reviewed" ? (
            <Button
              disabled={pending || unverified > 0 || negative > 0}
              onClick={() => {
                if (!window.confirm("Approve this payroll? The month's leave, time and attendance will be locked."))
                  return;
                run(() => advanceRun(companyId, runId, "approve"));
              }}
            >
              Approve
            </Button>
          ) : null}
          {status === "approved" ? (
            <>
              <label className="flex items-center gap-2 text-sm">
                Paid on
                <Input
                  type="date"
                  value={paidOn}
                  max={today}
                  onChange={(e) => setPaidOn(e.target.value)}
                  className="h-9 w-40"
                />
              </label>
              <Button disabled={pending} onClick={() => run(() => markPaid(companyId, runId, paidOn))}>
                Mark paid
              </Button>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  const reason = window.prompt("Why reopen this payroll? (This is recorded.)") ?? "";
                  if (reason.trim()) run(() => reopenRun(companyId, runId, reason));
                }}
              >
                Reopen…
              </Button>
            </>
          ) : null}
          {status === "paid" ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => {
                if (window.confirm("Lock this payroll for good? Corrections then go into a later month."))
                  run(() => advanceRun(companyId, runId, "lock"));
              }}
            >
              Lock
            </Button>
          ) : null}
        </div>
      ) : null}
      {status === "reviewed" && (unverified > 0 || negative > 0) ? (
        <p className="text-sm text-muted-foreground">
          {negative > 0 ? `${negative} payslip${negative === 1 ? " has" : "s have"} a negative net pay. ` : ""}
          {unverified > 0 ? "Statutory rules are awaiting verification. " : ""}
          Approval is blocked until this is fixed.
        </p>
      ) : null}
      {status === "reviewed" && secondApprover ? (
        <p className="text-sm text-muted-foreground">
          Second approval is on: someone other than the person who computed must approve.
        </p>
      ) : null}
      {hasItems ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Download:</span>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => download("register")}>
            Register
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => download("pf")}>
            PF summary
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => download("esi")}>
            ESI summary
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={pending || !approved}
            onClick={() => download("bank")}
            title={approved ? undefined : "After approval"}
          >
            Bank file
          </Button>
        </div>
      ) : null}
    </section>
  );
}

interface ItemRow {
  id: string;
  name: string;
  code: string;
  paidDays: string;
  lopDays: string;
  gross: string;
  deductions: string;
  net: string;
  prevNet: string | null;
  lines: { code: string; label: string; side: string; amount: string }[];
}

export function RunItems({ rows }: { rows: ItemRow[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Person</TableHead>
            <TableHead className="text-right">Paid days</TableHead>
            <TableHead className="text-right">LOP</TableHead>
            <TableHead className="text-right">Gross</TableHead>
            <TableHead className="text-right">Deductions</TableHead>
            <TableHead className="text-right">Net pay</TableHead>
            <TableHead className="text-right">vs last month</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const variance = r.prevNet === null ? null : money(r.net).minus(money(r.prevNet));
            return (
              <Fragment key={r.id}>
                <TableRow data-testid="payroll-item">
                  <TableCell>
                    <button
                      type="button"
                      className="font-medium hover:underline"
                      aria-expanded={open === r.id}
                      onClick={() => setOpen(open === r.id ? null : r.id)}
                    >
                      {r.name}
                    </button>
                    <span className="ml-2 text-xs text-muted-foreground">{r.code}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{Number(r.paidDays)}</TableCell>
                  <TableCell className="text-right tabular-nums">{Number(r.lopDays) || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{inr(r.gross)}</TableCell>
                  <TableCell className="text-right tabular-nums">{inr(r.deductions)}</TableCell>
                  <TableCell
                    className={`text-right font-medium tabular-nums ${money(r.net).isNegative() ? "text-destructive" : ""}`}
                  >
                    {inr(r.net)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {variance === null
                      ? "new"
                      : variance.isZero()
                        ? "same"
                        : `${variance.isNegative() ? "" : "+"}${inr(variance.toFixed(2))}`}
                  </TableCell>
                </TableRow>
                {open === r.id ? (
                  <TableRow>
                    <TableCell colSpan={7} className="bg-muted/30">
                      <div className="grid gap-4 py-2 text-sm sm:grid-cols-3">
                        {(["earning", "deduction", "employer", "reimbursement"] as const).map((side) => (
                          <div key={side}>
                            <p className="mb-1 font-medium">
                              {side === "earning"
                                ? "Earnings"
                                : side === "deduction"
                                  ? "Deductions"
                                  : side === "employer"
                                    ? "Employer contributions"
                                    : "Reimbursements (in net pay, not salary)"}
                            </p>
                            <dl className="grid grid-cols-[1fr_auto] gap-x-4">
                              {r.lines
                                .filter((l) => l.side === side)
                                .map((l) => (
                                  <Fragment key={l.code}>
                                    <dt>{l.label}</dt>
                                    <dd className="text-right tabular-nums">{inr(l.amount)}</dd>
                                  </Fragment>
                                ))}
                            </dl>
                          </div>
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                ) : null}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
