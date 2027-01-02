"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { downloadText } from "@/components/shared/download";
import { Field, FormError, SubmitButton, useFormAction } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  cancelClaim,
  cancelTravel,
  decideClaim,
  exportExpenses,
  financeCheck,
  issueAdvance,
  receiptLink,
  reimburseClaim,
  removeLine,
  reopenWindow,
  requestTravel,
  saveCityTier,
  saveClaim,
  saveExpenseCategory,
  saveExpenseSettings,
  saveLimit,
  removeLimit,
  saveLine,
  submitClaim,
  uploadReceipt,
} from "@/features/expenses/actions";
import { LIMIT_PER, MODES, VEHICLE_LABEL, VEHICLES, type LineInput } from "@/features/expenses/schemas";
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

export function TripForm({ companyId, today }: { companyId: string; today: string }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<ActionResult>(async (prev, form) => {
    const res = await requestTravel(prev, form);
    if (res.ok) {
      toast.success(res.message ?? "Sent");
      router.refresh();
    }
    return res;
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" key={state?.ok ? "sent" : "form"}>
      <input type="hidden" name="companyId" value={companyId} />
      <div className="sm:col-span-2">
        <Field label="Purpose" htmlFor="purpose">
          <Input id="purpose" name="purpose" required maxLength={300} placeholder="Customer visit, Acme Pune plant" />
        </Field>
      </div>
      <Field label="From" htmlFor="fromCity">
        <Input id="fromCity" name="fromCity" required maxLength={60} />
      </Field>
      <Field label="To" htmlFor="toCity">
        <Input id="toCity" name="toCity" required maxLength={60} />
      </Field>
      <Field label="Leaving on" htmlFor="departOn">
        <Input id="departOn" name="departOn" type="date" min={today} required />
      </Field>
      <Field label="Back on" htmlFor="returnOn">
        <Input id="returnOn" name="returnOn" type="date" min={today} required />
      </Field>
      <Field label="Travelling by" htmlFor="mode">
        <NativeSelect id="mode" name="mode" defaultValue="rail">
          {MODES.map((m) => (
            <option key={m} value={m}>
              {m === "air" ? "Air" : m === "rail" ? "Train" : m === "bus" ? "Bus" : m === "car" ? "Car" : "Other"}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Estimated cost (₹)" htmlFor="estimatedCost" hint="Optional">
        <Input id="estimatedCost" name="estimatedCost" inputMode="decimal" />
      </Field>
      <Field label="Advance needed (₹)" htmlFor="advanceRequested" hint="Optional: paid by the company before you go">
        <Input id="advanceRequested" name="advanceRequested" inputMode="decimal" />
      </Field>
      <FormError state={state} />
      <div className="sm:col-span-2">
        <SubmitButton pending={pending}>Send for approval</SubmitButton>
      </div>
    </form>
  );
}

export function CancelTripButton({ companyId, requestId }: { companyId: string; requestId: string }) {
  const [pending, run] = useRun();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => cancelTravel(companyId, requestId))}>
      Cancel trip
    </Button>
  );
}

export function NewClaimForm({ companyId, trips }: { companyId: string; trips: Option[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [trip, setTrip] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_16rem_auto] sm:items-end">
      <Field label="Claim title" htmlFor="claimTitle">
        <Input
          id="claimTitle"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Pune visit, March"
        />
      </Field>
      <Field label="For a trip" htmlFor="claimTrip">
        <NativeSelect id="claimTrip" value={trip} onChange={(e) => setTrip(e.target.value)}>
          <option value="">No trip</option>
          {trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Button
        disabled={pending || title.trim().length < 3}
        onClick={() =>
          start(async () => {
            const res = await saveClaim(companyId, null, { title, travelRequestId: trip });
            if (!res.ok) return void toast.error(res.error);
            router.push(`/expenses/claims/${res.data.id}`);
          })
        }
      >
        Start a claim
      </Button>
    </div>
  );
}

export interface CategoryOption extends Option {
  kind: "amount" | "mileage" | "per_diem";
  requiresReceipt: boolean;
}

export function LineForm({
  companyId,
  claimId,
  categories,
  today,
  rates,
}: {
  companyId: string;
  claimId: string;
  categories: CategoryOption[];
  today: string;
  rates: Record<string, number>;
}) {
  const blank = {
    categoryId: "",
    spentOn: today,
    description: "",
    city: "",
    units: "1",
    amount: "",
    km: "",
    vehicle: "" as LineInput["vehicle"],
    justification: "",
    vendorName: "",
    vendorGstin: "",
    invoiceNo: "",
    gstAmount: "",
    companyGstinOnBill: false,
  };
  const [v, setV] = useState(blank);
  const [pending, run] = useRun();
  const set = (k: keyof typeof blank, value: string | boolean) => setV((x) => ({ ...x, [k]: value }));
  const cat = categories.find((c) => c.id === v.categoryId);
  const kind = cat?.kind ?? "amount";
  const rate = v.vehicle ? rates[v.vehicle] : undefined;
  const kmAmount = rate && v.km ? (Number(v.km) * rate).toFixed(2) : null;

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="Category" htmlFor="lineCat">
        <NativeSelect id="lineCat" value={v.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
          <option value="">Choose…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Date" htmlFor="lineDate">
        <Input
          id="lineDate"
          type="date"
          max={today}
          value={v.spentOn}
          onChange={(e) => set("spentOn", e.target.value)}
        />
      </Field>
      <Field label="City" htmlFor="lineCity" hint="Decides the city tier for limits">
        <Input id="lineCity" value={v.city} onChange={(e) => set("city", e.target.value)} maxLength={60} />
      </Field>
      <div className="sm:col-span-3">
        <Field label="Description" htmlFor="lineDesc">
          <Input
            id="lineDesc"
            value={v.description}
            onChange={(e) => set("description", e.target.value)}
            maxLength={300}
          />
        </Field>
      </div>
      {kind === "mileage" ? (
        <>
          <Field label="Distance (km)" htmlFor="lineKm">
            <Input id="lineKm" inputMode="decimal" value={v.km} onChange={(e) => set("km", e.target.value)} />
          </Field>
          <Field label="Vehicle" htmlFor="lineVehicle" hint={kmAmount ? `₹${kmAmount} at ₹${rate}/km` : undefined}>
            <NativeSelect id="lineVehicle" value={v.vehicle} onChange={(e) => set("vehicle", e.target.value)}>
              <option value="">Choose…</option>
              {VEHICLES.map((k) => (
                <option key={k} value={k}>
                  {VEHICLE_LABEL[k]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </>
      ) : (
        <>
          <Field
            label={kind === "per_diem" ? "Days" : "Days or nights"}
            htmlFor="lineUnits"
            hint={kind === "per_diem" ? "The daily amount comes from the policy" : "For per-day or per-night limits"}
          >
            <Input id="lineUnits" inputMode="decimal" value={v.units} onChange={(e) => set("units", e.target.value)} />
          </Field>
          {kind === "amount" ? (
            <Field label="Amount (₹)" htmlFor="lineAmount">
              <Input
                id="lineAmount"
                inputMode="decimal"
                value={v.amount}
                onChange={(e) => set("amount", e.target.value)}
              />
            </Field>
          ) : null}
        </>
      )}
      {kind === "amount" ? (
        <details className="sm:col-span-3">
          <summary className="cursor-pointer text-sm font-medium">Tax invoice details (for GST credit)</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <Field label="Vendor" htmlFor="lineVendor">
              <Input id="lineVendor" value={v.vendorName} onChange={(e) => set("vendorName", e.target.value)} />
            </Field>
            <Field label="Vendor GSTIN" htmlFor="lineGstin">
              <Input
                id="lineGstin"
                value={v.vendorGstin}
                onChange={(e) => set("vendorGstin", e.target.value)}
                maxLength={15}
              />
            </Field>
            <Field label="Invoice number" htmlFor="lineInvoice">
              <Input
                id="lineInvoice"
                value={v.invoiceNo}
                onChange={(e) => set("invoiceNo", e.target.value)}
                maxLength={40}
              />
            </Field>
            <Field label="GST on the bill (₹)" htmlFor="lineGst">
              <Input
                id="lineGst"
                inputMode="decimal"
                value={v.gstAmount}
                onChange={(e) => set("gstAmount", e.target.value)}
              />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={v.companyGstinOnBill}
                onChange={(e) => set("companyGstinOnBill", e.target.checked)}
              />
              The bill is in the company&apos;s name and GSTIN
            </label>
          </div>
        </details>
      ) : null}
      <div className="sm:col-span-3">
        <Field
          label="Justification"
          htmlFor="lineJust"
          hint="Needed only if the expense is above the policy limit; your approver sees it"
        >
          <Textarea
            id="lineJust"
            value={v.justification}
            onChange={(e) => set("justification", e.target.value)}
            maxLength={500}
          />
        </Field>
      </div>
      <div className="sm:col-span-3">
        <Button
          disabled={pending || !v.categoryId || v.description.trim().length < 2}
          onClick={() =>
            run(
              () => saveLine(companyId, claimId, null, v),
              () => setV({ ...blank, spentOn: v.spentOn, city: v.city }),
            )
          }
        >
          Add expense
        </Button>
        {cat?.requiresReceipt && kind === "amount" ? (
          <span className="ml-3 text-sm text-muted-foreground">
            This category needs a receipt: attach it after adding.
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function ReceiptUpload({ companyId, lineId }: { companyId: string; lineId: string }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<ActionResult>(async (prev, form) => {
    const res = await uploadReceipt(prev, form);
    if (res.ok) {
      toast.success(res.message ?? "Attached");
      router.refresh();
    }
    return res;
  });
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="lineId" value={lineId} />
      <Input
        type="file"
        name="file"
        accept="application/pdf,image/png,image/jpeg"
        className="h-8 w-56 text-xs"
        aria-label="Receipt"
        required
      />
      <SubmitButton size="sm" variant="outline" pending={pending}>
        Attach
      </SubmitButton>
      {state && !state.ok ? <span className="text-xs text-destructive">{state.error}</span> : null}
    </form>
  );
}

export function ReceiptButton({ companyId, lineId }: { companyId: string; lineId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="link"
      className="h-auto p-0"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await receiptLink(companyId, lineId);
          if (res.ok) window.open(res.data.url, "_blank", "noopener");
          else toast.error(res.error);
        })
      }
    >
      View receipt
    </Button>
  );
}

export function RemoveLineButton({ companyId, lineId }: { companyId: string; lineId: string }) {
  const [pending, run] = useRun();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => removeLine(companyId, lineId))}>
      Remove
    </Button>
  );
}

export function ClaimOwnerActions({
  companyId,
  claimId,
  status,
}: {
  companyId: string;
  claimId: string;
  status: string;
}) {
  const [pending, run] = useRun();
  return (
    <div className="flex flex-wrap gap-2">
      {status === "draft" ? (
        <Button disabled={pending} onClick={() => run(() => submitClaim(companyId, claimId))}>
          Submit for approval
        </Button>
      ) : null}
      {status === "draft" || status === "submitted" ? (
        <Button variant="outline" disabled={pending} onClick={() => run(() => cancelClaim(companyId, claimId))}>
          Cancel claim
        </Button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Approver
// ---------------------------------------------------------------------------------------------------------

export function DecideClaim({
  companyId,
  claimId,
  lines,
}: {
  companyId: string;
  claimId: string;
  lines: { id: string; label: string; amount: string; overLimit: boolean }[];
}) {
  const [amounts, setAmounts] = useState<Record<string, string>>(
    Object.fromEntries(lines.map((l) => [l.id, l.amount])),
  );
  const [note, setNote] = useState("");
  const [pending, run] = useRun();
  const changed = lines
    .filter((l) => amounts[l.id] !== l.amount)
    .map((l) => ({ id: l.id, approvedAmount: amounts[l.id] ?? l.amount }));
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        {lines.map((l) => (
          <div key={l.id} className="flex flex-wrap items-center gap-3 text-sm">
            <span className="min-w-0 flex-1">
              {l.label}
              {l.overLimit ? <span className="ml-2 text-amber-700">over the limit</span> : null}
            </span>
            <span className="tabular-nums text-muted-foreground">claimed ₹{l.amount}</span>
            <Input
              aria-label={`Approve for ${l.label}`}
              className="h-8 w-32"
              inputMode="decimal"
              value={amounts[l.id]}
              onChange={(e) => setAmounts((a) => ({ ...a, [l.id]: e.target.value }))}
            />
          </div>
        ))}
      </div>
      <Field label="Note" htmlFor="decisionNote" hint="Needed to reject or to reduce an amount; the employee sees it">
        <Input id="decisionNote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
      <div className="flex gap-2">
        <Button disabled={pending} onClick={() => run(() => decideClaim(companyId, claimId, true, note, changed))}>
          {changed.length ? "Approve with changes" : "Approve"}
        </Button>
        <Button
          variant="outline"
          disabled={pending || !note.trim()}
          onClick={() => run(() => decideClaim(companyId, claimId, false, note))}
        >
          Reject
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------------------

export function FinanceCheckButton({ companyId, claimId }: { companyId: string; claimId: string }) {
  const [pending, run] = useRun();
  return (
    <Button size="sm" disabled={pending} onClick={() => run(() => financeCheck(companyId, claimId))}>
      Mark checked
    </Button>
  );
}

export function ReimburseForm({ companyId, claimId, month }: { companyId: string; claimId: string; month: string }) {
  const [via, setVia] = useState<"payroll" | "bank">("payroll");
  const [m, setM] = useState(month);
  const [ref, setRef] = useState("");
  const [pending, run] = useRun();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field label="Pay through" htmlFor={`via-${claimId}`}>
        <NativeSelect id={`via-${claimId}`} value={via} onChange={(e) => setVia(e.target.value as "payroll" | "bank")}>
          <option value="payroll">Payroll</option>
          <option value="bank">Bank transfer (already paid)</option>
        </NativeSelect>
      </Field>
      {via === "payroll" ? (
        <Field label="Month" htmlFor={`m-${claimId}`}>
          <Input id={`m-${claimId}`} type="month" value={m} onChange={(e) => setM(e.target.value)} />
        </Field>
      ) : (
        <Field label="Transfer reference" htmlFor={`ref-${claimId}`}>
          <Input id={`ref-${claimId}`} value={ref} onChange={(e) => setRef(e.target.value)} maxLength={60} />
        </Field>
      )}
      <Button
        size="sm"
        disabled={pending || (via === "payroll" ? !m : ref.trim().length < 3)}
        onClick={() =>
          run(() => reimburseClaim(companyId, { claimId, via, month: via === "payroll" ? m : "", reference: ref }))
        }
      >
        Reimburse
      </Button>
    </div>
  );
}

export function ReopenWindowForm({ companyId, claimId }: { companyId: string; claimId: string }) {
  const [reason, setReason] = useState("");
  const [pending, run] = useRun();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Allow older expenses on this claim" htmlFor="reopenReason">
        <Input
          id="reopenReason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason"
          maxLength={300}
        />
      </Field>
      <Button
        size="sm"
        variant="outline"
        disabled={pending || reason.trim().length < 3}
        onClick={() => run(() => reopenWindow(companyId, claimId, reason))}
      >
        Reopen
      </Button>
    </div>
  );
}

export function AdvanceForm({
  companyId,
  requestId,
  suggested,
  today,
}: {
  companyId: string;
  requestId: string;
  suggested: string;
  today: string;
}) {
  const [amount, setAmount] = useState(suggested);
  const [on, setOn] = useState(today);
  const [ref, setRef] = useState("");
  const [pending, run] = useRun();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Input
        aria-label="Advance amount"
        className="h-8 w-28"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      <Input aria-label="Paid on" className="h-8 w-40" type="date" value={on} onChange={(e) => setOn(e.target.value)} />
      <Input
        aria-label="Reference"
        className="h-8 w-36"
        placeholder="Reference"
        value={ref}
        onChange={(e) => setRef(e.target.value)}
      />
      <Button
        size="sm"
        disabled={pending || !amount}
        onClick={() => run(() => issueAdvance(companyId, { requestId, amount, issuedOn: on, reference: ref }))}
      >
        Record advance
      </Button>
    </div>
  );
}

export function ExportForm({ companyId, from, to }: { companyId: string; from: string; to: string }) {
  const [f, setF] = useState(from);
  const [t, setT] = useState(to);
  const [pending, start] = useTransition();
  const go = (kind: "claims" | "gst") =>
    start(async () => {
      const res = await exportExpenses(companyId, kind, f, t);
      if (res.ok) downloadText(res.data.csv, res.data.fileName);
      else toast.error(res.error);
    });
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="From" htmlFor="expFrom">
        <Input id="expFrom" type="date" value={f} onChange={(e) => setF(e.target.value)} />
      </Field>
      <Field label="To" htmlFor="expTo">
        <Input id="expTo" type="date" value={t} onChange={(e) => setT(e.target.value)} />
      </Field>
      <Button variant="outline" disabled={pending} onClick={() => go("claims")}>
        <Download aria-hidden /> Claims register
      </Button>
      <Button variant="outline" disabled={pending} onClick={() => go("gst")}>
        <Download aria-hidden /> GST register
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Policy
// ---------------------------------------------------------------------------------------------------------

export function PolicyForm({
  companyId,
  initial,
}: {
  companyId: string;
  initial: {
    claimWindowDays: number;
    receiptRequiredAbove: string;
    requireFinanceCheck: boolean;
    tripApprovalRequired: boolean;
    mileage: Record<string, number>;
    gstins: string[];
  };
}) {
  const [v, setV] = useState({ ...initial, gstinText: initial.gstins.join("\n") });
  const [pending, run] = useRun();
  return (
    <div className="grid max-w-2xl gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Claim window (days)" htmlFor="window" hint="Older expenses need an admin to reopen the claim">
          <Input
            id="window"
            type="number"
            min={7}
            max={365}
            value={v.claimWindowDays}
            onChange={(e) => setV({ ...v, claimWindowDays: Number(e.target.value) })}
          />
        </Field>
        <Field
          label="Receipt needed above (₹)"
          htmlFor="receiptAbove"
          hint="For categories that do not always need one"
        >
          <Input
            id="receiptAbove"
            inputMode="decimal"
            value={v.receiptRequiredAbove}
            onChange={(e) => setV({ ...v, receiptRequiredAbove: e.target.value })}
          />
        </Field>
        {VEHICLES.map((k) => (
          <Field key={k} label={`${VEHICLE_LABEL[k]} (₹ per km)`} htmlFor={`rate-${k}`}>
            <Input
              id={`rate-${k}`}
              inputMode="decimal"
              value={String(v.mileage[k] ?? "")}
              onChange={(e) => setV({ ...v, mileage: { ...v.mileage, [k]: Number(e.target.value) } })}
            />
          </Field>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={v.requireFinanceCheck}
          onChange={(e) => setV({ ...v, requireFinanceCheck: e.target.checked })}
        />
        After approval, an admin other than the approver checks each claim before it is reimbursed
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={v.tripApprovalRequired}
          onChange={(e) => setV({ ...v, tripApprovalRequired: e.target.checked })}
        />
        Travel expenses (air, train, bus, hotel, per diem, visa) need an approved trip
      </label>
      <Field
        label="Company GSTINs"
        htmlFor="gstins"
        hint="One per line. Hotels should bill the GSTIN of the state they are in."
      >
        <Textarea
          id="gstins"
          value={v.gstinText}
          onChange={(e) => setV({ ...v, gstinText: e.target.value })}
          rows={3}
        />
      </Field>
      <div>
        <Button
          disabled={pending}
          onClick={() =>
            run(() =>
              saveExpenseSettings(companyId, {
                claimWindowDays: v.claimWindowDays,
                receiptRequiredAbove: v.receiptRequiredAbove,
                requireFinanceCheck: v.requireFinanceCheck,
                tripApprovalRequired: v.tripApprovalRequired,
                mileage: v.mileage,
                gstins: v.gstinText.split(/\s+/).filter(Boolean),
              }),
            )
          }
        >
          Save policy
        </Button>
      </div>
    </div>
  );
}

export function CategoryRow({
  companyId,
  row,
}: {
  companyId: string;
  row: {
    id: string;
    name: string;
    requiresReceipt: boolean;
    travel: boolean;
    taxable: boolean;
    itcEligible: boolean;
    active: boolean;
    reviewedOn: string | null;
  };
}) {
  const [v, setV] = useState(row);
  const [pending, run] = useRun();
  const box = (k: "requiresReceipt" | "travel" | "taxable" | "itcEligible" | "active", label: string) => (
    <label className="flex items-center gap-1.5 text-sm">
      <input type="checkbox" checked={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
      <span className="w-52 font-medium">{row.name}</span>
      {box("requiresReceipt", "Receipt always")}
      {box("travel", "Travel")}
      {box("taxable", "Taxable")}
      {box("itcEligible", "GST credit")}
      {box("active", "Active")}
      <span className="text-xs text-muted-foreground">
        {row.reviewedOn ? `Tax flags confirmed ${row.reviewedOn}` : "Tax flags not confirmed"}
      </span>
      <div className="ml-auto flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => run(() => saveExpenseCategory(companyId, row.id, { ...v, reviewed: false }))}
        >
          Save
        </Button>
        <Button
          size="sm"
          disabled={pending}
          onClick={() => run(() => saveExpenseCategory(companyId, row.id, { ...v, reviewed: true }))}
        >
          Save as confirmed
        </Button>
      </div>
    </div>
  );
}

export function LimitForm({ companyId, categories }: { companyId: string; categories: Option[] }) {
  const blank = {
    categoryId: "",
    grade: "",
    cityTier: "" as "" | "1" | "2" | "3",
    amount: "",
    per: "day" as (typeof LIMIT_PER)[number],
  };
  const [v, setV] = useState(blank);
  const [pending, run] = useRun();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Category" htmlFor="limCat">
        <NativeSelect id="limCat" value={v.categoryId} onChange={(e) => setV({ ...v, categoryId: e.target.value })}>
          <option value="">Choose…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Grade" htmlFor="limGrade" hint="Empty = everyone">
        <Input id="limGrade" className="w-24" value={v.grade} onChange={(e) => setV({ ...v, grade: e.target.value })} />
      </Field>
      <Field label="City tier" htmlFor="limTier">
        <NativeSelect
          id="limTier"
          value={v.cityTier}
          onChange={(e) => setV({ ...v, cityTier: e.target.value as "" | "1" | "2" | "3" })}
        >
          <option value="">Any</option>
          <option value="1">1</option>
          <option value="2">2</option>
          <option value="3">3</option>
        </NativeSelect>
      </Field>
      <Field label="Amount (₹)" htmlFor="limAmount">
        <Input
          id="limAmount"
          className="w-28"
          inputMode="decimal"
          value={v.amount}
          onChange={(e) => setV({ ...v, amount: e.target.value })}
        />
      </Field>
      <Field label="Per" htmlFor="limPer">
        <NativeSelect
          id="limPer"
          value={v.per}
          onChange={(e) => setV({ ...v, per: e.target.value as (typeof LIMIT_PER)[number] })}
        >
          {LIMIT_PER.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Button
        disabled={pending || !v.categoryId || !v.amount}
        onClick={() =>
          run(
            () => saveLimit(companyId, v),
            () => setV(blank),
          )
        }
      >
        Add limit
      </Button>
    </div>
  );
}

export function RemoveLimitButton({ companyId, limitId }: { companyId: string; limitId: string }) {
  const [pending, run] = useRun();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => removeLimit(companyId, limitId))}>
      Remove
    </Button>
  );
}

export function CityTierForm({ companyId }: { companyId: string }) {
  const [city, setCity] = useState("");
  const [tier, setTier] = useState("2");
  const [pending, run] = useRun();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="City" htmlFor="tierCity">
        <Input id="tierCity" value={city} onChange={(e) => setCity(e.target.value)} />
      </Field>
      <Field label="Tier" htmlFor="tierTier">
        <NativeSelect id="tierTier" value={tier} onChange={(e) => setTier(e.target.value)}>
          <option value="1">1</option>
          <option value="2">2</option>
          <option value="3">3</option>
        </NativeSelect>
      </Field>
      <Button
        disabled={pending || city.trim().length < 2}
        onClick={() =>
          run(
            () => saveCityTier(companyId, { city, tier }),
            () => setCity(""),
          )
        }
      >
        Save
      </Button>
    </div>
  );
}
