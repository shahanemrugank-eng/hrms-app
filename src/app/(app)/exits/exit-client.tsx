"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { downloadText } from "@/components/shared/download";
import { Field, FormError, SubmitButton, useFormAction } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  acceptSeparation,
  addFnfItem,
  approveFnf,
  cancelFnfItem,
  cancelSeparation,
  changeLastDay,
  closeSeparation,
  completeClearance,
  computeSettlement,
  eraseOptionalData,
  exportExits,
  markFnfPaid,
  recordSeparation,
  refreshExitTasks,
  reviewFnf,
  saveExitInterview,
  saveExitSettings,
  saveExitTemplateItem,
  setFnfTds,
  setLeaveEncashable,
  submitResignation,
  updateExitTask,
  withdrawResignation,
} from "@/features/exit/actions";
import {
  EPF_LABEL,
  EPF_REASONS,
  OWNER_LABEL,
  REASON_LABEL,
  REASONS,
  RESIGNATION_REASONS,
  SEPARATION_TYPES,
  SHORTFALL_ACTIONS,
  SHORTFALL_LABEL,
  TYPE_LABEL,
} from "@/features/exit/schemas";
import { issueLetter } from "@/features/onboarding/actions";
import type { ActionResult } from "@/lib/action";

function useRun() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<ActionResult<unknown>>, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.message ?? "Done");
        after?.();
        router.refresh();
      } else toast.error(res.error);
    });
  return [pending, run] as const;
}

export interface Option {
  id: string;
  name: string;
}

// ---------------------------------------------------------------------------------------------------------
// Employee
// ---------------------------------------------------------------------------------------------------------

export function ResignForm({
  companyId,
  suggestedLastDay,
  today,
}: {
  companyId: string;
  suggestedLastDay: string;
  today: string;
}) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<ActionResult>(async (prev, form) => {
    const res = await submitResignation(prev, form);
    if (res.ok) {
      toast.success(res.message ?? "Sent");
      router.refresh();
    }
    return res;
  });
  return (
    <form onSubmit={onSubmit} className="grid max-w-xl gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      <Field
        label="Last working day you propose"
        htmlFor="lastDay"
        hint="Your notice period decides the default. Your manager can agree an earlier or later day."
      >
        <Input id="lastDay" name="lastDay" type="date" min={today} defaultValue={suggestedLastDay} required />
      </Field>
      <Field label="Main reason" htmlFor="reason">
        <NativeSelect id="reason" name="reason" defaultValue="" required>
          <option value="" disabled>
            Choose…
          </option>
          {RESIGNATION_REASONS.map((r) => (
            <option key={r} value={r}>
              {REASON_LABEL[r]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Note to your manager (optional)" htmlFor="reasonText">
        <Textarea id="reasonText" name="reasonText" maxLength={1000} rows={3} />
      </Field>
      <FormError state={state} />
      <div>
        <SubmitButton pending={pending}>Send resignation</SubmitButton>
      </div>
    </form>
  );
}

export function WithdrawButton({ companyId, separationId }: { companyId: string; separationId: string }) {
  const [pending, run] = useRun();
  const confirm = useConfirm();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={async () => {
        if (await confirm({ title: "Withdraw your resignation?", confirmLabel: "Withdraw" }))
          run(() => withdrawResignation(companyId, separationId));
      }}
    >
      Withdraw resignation
    </Button>
  );
}

export function TaskButtons({ companyId, taskId, status }: { companyId: string; taskId: string; status: string }) {
  const [pending, run] = useRun();
  if (status !== "pending") {
    return (
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => run(() => updateExitTask(companyId, taskId, "pending"))}
      >
        Reopen
      </Button>
    );
  }
  return (
    <div className="flex gap-2">
      <Button size="sm" disabled={pending} onClick={() => run(() => updateExitTask(companyId, taskId, "done"))}>
        Done
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => run(() => updateExitTask(companyId, taskId, "not_applicable"))}
      >
        Not needed
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Manager / admin: acceptance
// ---------------------------------------------------------------------------------------------------------

export function AcceptForm({
  companyId,
  separationId,
  requestedLastDay,
  isAdmin,
  hasReports,
  managers,
}: {
  companyId: string;
  separationId: string;
  requestedLastDay: string;
  isAdmin: boolean;
  hasReports: boolean;
  managers: Option[];
}) {
  const [pending, run] = useRun();
  const [lastDay, setLastDay] = useState(requestedLastDay);
  const [action, setAction] = useState("");
  const [note, setNote] = useState("");
  const [replacement, setReplacement] = useState("");
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Agreed last day" htmlFor={`ld-${separationId}`}>
        <Input id={`ld-${separationId}`} type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} />
      </Field>
      <Field
        label="If notice is short"
        htmlFor={`sa-${separationId}`}
        hint={isAdmin ? undefined : "Only an admin can waive or set it off against leave."}
      >
        <NativeSelect id={`sa-${separationId}`} value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Company default (recover)</option>
          {SHORTFALL_ACTIONS.filter((a) => isAdmin || a === "recover").map((a) => (
            <option key={a} value={a}>
              {SHORTFALL_LABEL[a]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {hasReports ? (
        <Field label="Their reports move to" htmlFor={`rm-${separationId}`} hint="Default: the leaver's own manager.">
          <NativeSelect id={`rm-${separationId}`} value={replacement} onChange={(e) => setReplacement(e.target.value)}>
            <option value="">The leaver&apos;s manager</option>
            {managers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      ) : null}
      <Field label="Note (needed to waive)" htmlFor={`nt-${separationId}`}>
        <Input id={`nt-${separationId}`} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="sm:col-span-2">
        <Button
          disabled={pending}
          onClick={() =>
            run(() =>
              acceptSeparation(companyId, separationId, {
                lastDay,
                shortfallAction: action as "" | "recover" | "waive" | "adjust_leave",
                note,
                replacementManager: replacement,
              }),
            )
          }
        >
          Accept resignation
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------------------

export function RecordForm({ companyId, people, today }: { companyId: string; people: Option[]; today: string }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<ActionResult>(async (prev, form) => {
    const res = await recordSeparation(prev, form);
    if (res.ok) {
      toast.success(res.message ?? "Recorded");
      const newId = (res.data as { id?: string } | undefined)?.id;
      if (newId) router.push(`/exits/${newId}`);
      else router.refresh();
    }
    return res;
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-3">
      <input type="hidden" name="companyId" value={companyId} />
      <Field label="Person" htmlFor="employeeId">
        <NativeSelect id="employeeId" name="employeeId" defaultValue="" required>
          <option value="" disabled>
            Choose…
          </option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Type" htmlFor="type">
        <NativeSelect id="type" name="type" defaultValue="resignation">
          {SEPARATION_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Reason" htmlFor="reason">
        <NativeSelect id="reason" name="reason" defaultValue="personal">
          {REASONS.map((r) => (
            <option key={r} value={r}>
              {REASON_LABEL[r]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Notice given on" htmlFor="submittedOn">
        <Input id="submittedOn" name="submittedOn" type="date" defaultValue={today} required />
      </Field>
      <Field label="Last working day" htmlFor="lastDay">
        <Input id="lastDay" name="lastDay" type="date" required />
      </Field>
      <Field label="Notice days" htmlFor="noticeDays" hint="Blank: the person's notice period.">
        <Input id="noticeDays" name="noticeDays" inputMode="numeric" maxLength={3} />
      </Field>
      <Field label="If notice is short" htmlFor="shortfallAction">
        <NativeSelect id="shortfallAction" name="shortfallAction" defaultValue="">
          <option value="">Default (recover on resignation)</option>
          {SHORTFALL_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {SHORTFALL_LABEL[a]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Note" htmlFor="reasonText">
          <Input id="reasonText" name="reasonText" maxLength={1000} />
        </Field>
      </div>
      <input type="hidden" name="shortfallNote" value="" />
      <div className="sm:col-span-3">
        <FormError state={state} />
        <SubmitButton pending={pending}>Record exit</SubmitButton>
      </div>
    </form>
  );
}

export function LastDayForm({
  companyId,
  separationId,
  current,
}: {
  companyId: string;
  separationId: string;
  current: string;
}) {
  const [pending, run] = useRun();
  const [day, setDay] = useState(current);
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Change last day" htmlFor="newLastDay">
        <Input id="newLastDay" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
      </Field>
      <Input
        aria-label="Reason"
        placeholder="Reason"
        className="max-w-xs"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => run(() => changeLastDay(companyId, separationId, day, reason))}
      >
        Change
      </Button>
    </div>
  );
}

export function CancelExitButton({ companyId, separationId }: { companyId: string; separationId: string }) {
  const [pending, run] = useRun();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open)
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        Cancel exit
      </Button>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        aria-label="Reason"
        placeholder="Why is the exit cancelled?"
        className="max-w-xs"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button
        variant="destructive"
        size="sm"
        disabled={pending}
        onClick={() => run(() => cancelSeparation(companyId, separationId, reason))}
      >
        Cancel exit
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
        Keep
      </Button>
    </div>
  );
}

export function ChecklistButtons({
  companyId,
  separationId,
  canClear,
}: {
  companyId: string;
  separationId: string;
  canClear: boolean;
}) {
  const [pending, run] = useRun();
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => run(() => refreshExitTasks(companyId, separationId))}
      >
        Check automatic tasks
      </Button>
      {canClear ? (
        <Button size="sm" disabled={pending} onClick={() => run(() => completeClearance(companyId, separationId))}>
          Complete clearance
        </Button>
      ) : null}
    </div>
  );
}

export function InterviewForm({
  companyId,
  separationId,
  today,
  initial,
}: {
  companyId: string;
  separationId: string;
  today: string;
  initial: Record<string, string> | null;
}) {
  const [pending, run] = useRun();
  const [v, setV] = useState({
    conductedOn: initial?.conductedOn ?? today,
    primaryReason: initial?.primaryReason ?? "better_opportunity",
    wouldReturn: initial?.wouldReturn ?? "maybe",
    rating: initial?.rating ?? "3",
    liked: initial?.liked ?? "",
    improve: initial?.improve ?? "",
    notes: initial?.notes ?? "",
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Held on" htmlFor="iv-date">
        <Input id="iv-date" type="date" value={v.conductedOn} onChange={set("conductedOn")} />
      </Field>
      <Field label="Main reason for leaving" htmlFor="iv-reason">
        <NativeSelect id="iv-reason" value={v.primaryReason} onChange={set("primaryReason")}>
          {REASONS.map((r) => (
            <option key={r} value={r}>
              {REASON_LABEL[r]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Would they come back?" htmlFor="iv-return">
        <NativeSelect id="iv-return" value={v.wouldReturn} onChange={set("wouldReturn")}>
          <option value="yes">Yes</option>
          <option value="maybe">Maybe</option>
          <option value="no">No</option>
        </NativeSelect>
      </Field>
      <Field label="Overall experience (1–5)" htmlFor="iv-rating">
        <NativeSelect id="iv-rating" value={v.rating} onChange={set("rating")}>
          {["1", "2", "3", "4", "5"].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="What they liked" htmlFor="iv-liked">
        <Textarea id="iv-liked" rows={2} maxLength={1000} value={v.liked} onChange={set("liked")} />
      </Field>
      <Field label="What could be better" htmlFor="iv-improve">
        <Textarea id="iv-improve" rows={2} maxLength={1000} value={v.improve} onChange={set("improve")} />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Notes (admins only)" htmlFor="iv-notes">
          <Textarea id="iv-notes" rows={2} maxLength={2000} value={v.notes} onChange={set("notes")} />
        </Field>
      </div>
      <div>
        <Button
          size="sm"
          disabled={pending}
          onClick={() => run(() => saveExitInterview(companyId, separationId, v as never))}
        >
          Save interview
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Settlement
// ---------------------------------------------------------------------------------------------------------

export interface SettlementControlsProps {
  companyId: string;
  statementId: string;
  separationId: string;
  status: string;
  tds: string;
  cleared: boolean;
  wagesPaid: boolean;
  today: string;
}

export function SettlementControls(p: SettlementControlsProps) {
  const [pending, run] = useRun();
  const confirm = useConfirm();
  const [tds, setTds] = useState(p.tds);
  const [paidOn, setPaidOn] = useState(p.today);
  const [ref, setRef] = useState("");
  const editable = ["draft", "computed", "reviewed"].includes(p.status);
  return (
    <div className="grid gap-3">
      {editable ? (
        <div className="flex flex-wrap items-end gap-2">
          <Field
            label="TDS on the settlement (₹)"
            htmlFor="fnf-tds"
            hint="Worked out by your tax adviser on the year's income."
          >
            <Input
              id="fnf-tds"
              inputMode="decimal"
              className="w-40"
              value={tds}
              onChange={(e) => setTds(e.target.value)}
            />
          </Field>
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => run(() => setFnfTds(p.companyId, p.statementId, p.separationId, tds))}
          >
            Save TDS
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {editable ? (
          <Button
            size="sm"
            disabled={pending}
            onClick={() => run(() => computeSettlement(p.companyId, p.statementId, p.separationId))}
          >
            {p.status === "draft" ? "Calculate" : "Calculate again"}
          </Button>
        ) : null}
        {p.status === "computed" ? (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => run(() => reviewFnf(p.companyId, p.statementId, p.separationId))}
          >
            Mark as reviewed
          </Button>
        ) : null}
        {p.status === "reviewed" ? (
          <Button
            size="sm"
            disabled={pending}
            onClick={async () => {
              const yes = await confirm({
                title: "Approve the settlement?",
                description:
                  "This freezes the final month for this person, debits the encashed leave, and marks their claims, advances and asset recoveries as settled. Payroll runs leave them out from now on.",
                confirmLabel: "Approve",
              });
              if (yes) run(() => approveFnf(p.companyId, p.statementId, p.separationId));
            }}
          >
            Approve
          </Button>
        ) : null}
      </div>
      {p.status === "approved" ? (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Paid on" htmlFor="fnf-paid">
            <Input id="fnf-paid" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          </Field>
          <Field label="Bank reference (UTR)" htmlFor="fnf-ref">
            <Input id="fnf-ref" maxLength={60} value={ref} onChange={(e) => setRef(e.target.value)} />
          </Field>
          {!p.wagesPaid ? (
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => run(() => markFnfPaid(p.companyId, p.statementId, p.separationId, "wages", paidOn, ref))}
            >
              Wages paid
            </Button>
          ) : null}
          <Button
            size="sm"
            disabled={pending || !p.cleared}
            title={p.cleared ? undefined : "Complete clearance first"}
            onClick={() => run(() => markFnfPaid(p.companyId, p.statementId, p.separationId, "all", paidOn, ref))}
          >
            Settlement paid
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function ItemForm({
  companyId,
  statementId,
  separationId,
}: {
  companyId: string;
  statementId: string;
  separationId: string;
}) {
  const [pending, run] = useRun();
  const [v, setV] = useState({ label: "", side: "earning", amount: "", reason: "" });
  return (
    <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_2fr_auto] sm:items-end">
      <Field label="Item" htmlFor="it-label">
        <Input id="it-label" value={v.label} maxLength={120} onChange={(e) => setV({ ...v, label: e.target.value })} />
      </Field>
      <Field label="Side" htmlFor="it-side">
        <NativeSelect id="it-side" value={v.side} onChange={(e) => setV({ ...v, side: e.target.value })}>
          <option value="earning">Pay</option>
          <option value="deduction">Recover</option>
        </NativeSelect>
      </Field>
      <Field label="Amount (₹)" htmlFor="it-amount">
        <Input
          id="it-amount"
          inputMode="decimal"
          value={v.amount}
          onChange={(e) => setV({ ...v, amount: e.target.value })}
        />
      </Field>
      <Field label="Reason" htmlFor="it-reason">
        <Input
          id="it-reason"
          value={v.reason}
          maxLength={500}
          onChange={(e) => setV({ ...v, reason: e.target.value })}
        />
      </Field>
      <Button
        size="sm"
        disabled={pending}
        onClick={() =>
          run(
            () => addFnfItem(companyId, statementId, separationId, v as never),
            () => setV({ label: "", side: "earning", amount: "", reason: "" }),
          )
        }
      >
        Add
      </Button>
    </div>
  );
}

export function RemoveItemButton({
  companyId,
  itemId,
  separationId,
}: {
  companyId: string;
  itemId: string;
  separationId: string;
}) {
  const [pending, run] = useRun();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => run(() => cancelFnfItem(companyId, itemId, separationId))}
    >
      Remove
    </Button>
  );
}

export function CloseForm({
  companyId,
  separationId,
  suggested,
}: {
  companyId: string;
  separationId: string;
  suggested: string;
}) {
  const [pending, run] = useRun();
  const [epf, setEpf] = useState(suggested);
  const [rehire, setRehire] = useState("yes");
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="EPF exit reason" htmlFor="cl-epf">
        <NativeSelect id="cl-epf" value={epf} onChange={(e) => setEpf(e.target.value)}>
          {EPF_REASONS.map((r) => (
            <option key={r} value={r}>
              {EPF_LABEL[r]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Eligible for rehire" htmlFor="cl-rehire">
        <NativeSelect id="cl-rehire" value={rehire} onChange={(e) => setRehire(e.target.value)}>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </NativeSelect>
      </Field>
      <Button
        size="sm"
        disabled={pending}
        onClick={() => run(() => closeSeparation(companyId, separationId, rehire === "yes", epf))}
      >
        Close exit
      </Button>
    </div>
  );
}

export function ExitLetterButton({
  companyId,
  employeeId,
  kind,
}: {
  companyId: string;
  employeeId: string;
  kind: "relieving" | "experience";
}) {
  const [pending, run] = useRun();
  const confirm = useConfirm();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={async () => {
        const yes = await confirm({
          title: `Issue the ${kind} letter?`,
          description: "The letter is generated from your template and stored with the person's documents.",
          confirmLabel: "Issue letter",
        });
        if (yes) run(() => issueLetter(companyId, employeeId, kind));
      }}
    >
      {pending ? "Issuing…" : `Issue ${kind} letter`}
    </Button>
  );
}

export function EraseButton({ companyId, employeeId }: { companyId: string; employeeId: string }) {
  const [pending, run] = useRun();
  const confirm = useConfirm();
  return (
    <Button
      variant="destructive"
      size="sm"
      disabled={pending}
      onClick={async () => {
        const yes = await confirm({
          title: "Erase optional personal data?",
          description:
            "Emergency contacts, nominees, personal email, blood group, marital status, address, photo and optional documents are erased. Payroll, tax and statutory records are kept. This cannot be undone.",
          confirmLabel: "Erase",
          destructive: true,
        });
        if (yes) run(() => eraseOptionalData(companyId, employeeId));
      }}
    >
      Erase optional data
    </Button>
  );
}

export function ExportExitsForm({ companyId, from, to }: { companyId: string; from: string; to: string }) {
  const [pending, start] = useTransition();
  const [range, setRange] = useState({ from, to });
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Last day from" htmlFor="ex-from">
        <Input
          id="ex-from"
          type="date"
          value={range.from}
          onChange={(e) => setRange({ ...range, from: e.target.value })}
        />
      </Field>
      <Field label="to" htmlFor="ex-to">
        <Input id="ex-to" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
      </Field>
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await exportExits(companyId, range.from, range.to);
            if (res.ok && res.data) downloadText(res.data.csv, `exits-${range.from}-to-${range.to}.csv`);
            else if (!res.ok) toast.error(res.error);
          })
        }
      >
        <Download aria-hidden /> Leavers for EPFO (CSV)
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------------------------------------

export function ExitSettingsForm({
  companyId,
  initial,
}: {
  companyId: string;
  initial: {
    defaultNoticeDays: number;
    shortfallBasis: "basic" | "gross";
    encashmentDivisor: 26 | 30;
    gratuityRoundHalfYear: boolean;
    withholdRelievingLetter: boolean;
    retentionYears: number;
    optionalEraseAfterMonths: number;
  };
}) {
  const [pending, run] = useRun();
  const [v, setV] = useState(initial);
  return (
    <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
      <Field
        label="Default notice period (days)"
        htmlFor="st-notice"
        hint="Used when a person has no notice period of their own."
      >
        <Input
          id="st-notice"
          inputMode="numeric"
          value={String(v.defaultNoticeDays)}
          onChange={(e) => setV({ ...v, defaultNoticeDays: Number(e.target.value) || 0 })}
        />
      </Field>
      <Field label="Notice shortfall and notice pay per day" htmlFor="st-basis">
        <NativeSelect
          id="st-basis"
          value={v.shortfallBasis}
          onChange={(e) => setV({ ...v, shortfallBasis: e.target.value as "basic" | "gross" })}
        >
          <option value="basic">Basic ÷ 30</option>
          <option value="gross">Gross ÷ 30</option>
        </NativeSelect>
      </Field>
      <Field label="Leave encashment per day" htmlFor="st-div">
        <NativeSelect
          id="st-div"
          value={String(v.encashmentDivisor)}
          onChange={(e) => setV({ ...v, encashmentDivisor: e.target.value === "30" ? 30 : 26 })}
        >
          <option value="26">Wages ÷ 26</option>
          <option value="30">Wages ÷ 30</option>
        </NativeSelect>
      </Field>
      <Field label="Gratuity: 6 months or more counts as a year" htmlFor="st-round" hint="Confirm with your counsel.">
        <NativeSelect
          id="st-round"
          value={v.gratuityRoundHalfYear ? "yes" : "no"}
          onChange={(e) => setV({ ...v, gratuityRoundHalfYear: e.target.value === "yes" })}
        >
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </NativeSelect>
      </Field>
      <Field label="Relieving letter" htmlFor="st-withhold">
        <NativeSelect
          id="st-withhold"
          value={v.withholdRelievingLetter ? "yes" : "no"}
          onChange={(e) => setV({ ...v, withholdRelievingLetter: e.target.value === "yes" })}
        >
          <option value="no">Issue after the last day</option>
          <option value="yes">Only after clearance</option>
        </NativeSelect>
      </Field>
      <Field label="Keep statutory records for (years)" htmlFor="st-ret">
        <Input
          id="st-ret"
          inputMode="numeric"
          value={String(v.retentionYears)}
          onChange={(e) => setV({ ...v, retentionYears: Number(e.target.value) || 0 })}
        />
      </Field>
      <Field label="Optional data can be erased after (months)" htmlFor="st-erase">
        <Input
          id="st-erase"
          inputMode="numeric"
          value={String(v.optionalEraseAfterMonths)}
          onChange={(e) => setV({ ...v, optionalEraseAfterMonths: Number(e.target.value) || 0 })}
        />
      </Field>
      <div className="sm:col-span-2">
        <Button disabled={pending} onClick={() => run(() => saveExitSettings(companyId, v))}>
          Save settings
        </Button>
      </div>
    </div>
  );
}

export function TemplateItemForm({
  companyId,
  item,
}: {
  companyId: string;
  item: {
    id: string;
    title: string;
    owner: string;
    required: boolean;
    due_offset_days: number;
    sort: number;
    active: boolean;
    auto: string | null;
  } | null;
}) {
  const [pending, run] = useRun();
  const [v, setV] = useState({
    title: item?.title ?? "",
    owner: item?.owner ?? "hr",
    required: item?.required ?? true,
    dueOffsetDays: item?.due_offset_days ?? 0,
    sort: item?.sort ?? 100,
    active: item?.active ?? true,
  });
  return (
    <div className="grid gap-2 sm:grid-cols-[3fr_1fr_1fr_1fr_1fr_auto] sm:items-end">
      <Field label="Task" htmlFor={`tt-${item?.id ?? "new"}`}>
        <Input
          id={`tt-${item?.id ?? "new"}`}
          value={v.title}
          maxLength={200}
          onChange={(e) => setV({ ...v, title: e.target.value })}
        />
      </Field>
      <Field label="Owner" htmlFor={`to-${item?.id ?? "new"}`}>
        <NativeSelect
          id={`to-${item?.id ?? "new"}`}
          value={v.owner}
          disabled={!!item?.auto}
          onChange={(e) => setV({ ...v, owner: e.target.value })}
        >
          {Object.entries(OWNER_LABEL).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Due (days from last day)" htmlFor={`td-${item?.id ?? "new"}`}>
        <Input
          id={`td-${item?.id ?? "new"}`}
          inputMode="numeric"
          value={String(v.dueOffsetDays)}
          onChange={(e) => setV({ ...v, dueOffsetDays: Number(e.target.value) || 0 })}
        />
      </Field>
      <Field label="Required" htmlFor={`tr-${item?.id ?? "new"}`}>
        <NativeSelect
          id={`tr-${item?.id ?? "new"}`}
          value={v.required ? "yes" : "no"}
          onChange={(e) => setV({ ...v, required: e.target.value === "yes" })}
        >
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </NativeSelect>
      </Field>
      <Field label="Active" htmlFor={`ta-${item?.id ?? "new"}`}>
        <NativeSelect
          id={`ta-${item?.id ?? "new"}`}
          value={v.active ? "yes" : "no"}
          onChange={(e) => setV({ ...v, active: e.target.value === "yes" })}
        >
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </NativeSelect>
      </Field>
      <Button
        size="sm"
        variant={item ? "outline" : "default"}
        disabled={pending}
        onClick={() =>
          run(
            () => saveExitTemplateItem(companyId, item?.id ?? null, v as never),
            item ? undefined : () => setV({ ...v, title: "" }),
          )
        }
      >
        {item ? "Save" : "Add"}
      </Button>
    </div>
  );
}

export function EncashToggle({ companyId, leaveTypeId, on }: { companyId: string; leaveTypeId: string; on: boolean }) {
  const [pending, run] = useRun();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => run(() => setLeaveEncashable(companyId, leaveTypeId, !on))}
    >
      {on ? "Stop encashing" : "Encash on exit"}
    </Button>
  );
}
