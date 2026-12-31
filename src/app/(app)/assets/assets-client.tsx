"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { downloadText } from "@/components/shared/download";
import { Field, FormError, SubmitButton, useFormAction } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  assignAsset,
  commitAssetImport,
  decideRecovery,
  exportAssets,
  previewAssetImport,
  proposeRecovery,
  recordAssetEvent,
  returnAsset,
  saveAsset,
  saveAssetSettings,
  saveCategory,
  type AssetImportPreview,
} from "@/features/assets/actions";
import { IMPORT_COLUMNS } from "@/features/assets/schemas";
import type { ActionResult } from "@/lib/action";
import { cn } from "@/lib/utils";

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
// Register
// ---------------------------------------------------------------------------------------------------------

export interface AssetFormValues {
  id?: string;
  tag: string;
  categoryId: string;
  name: string;
  make: string;
  model: string;
  serialNo: string;
  warrantyUntil: string;
  location: string;
  condition: string;
  notes: string;
  purchaseDate: string;
  cost: string;
  vendor: string;
  invoiceNo: string;
}

export function AssetForm({
  companyId,
  categories,
  initial,
}: {
  companyId: string;
  categories: (Option & { needsSerial: boolean })[];
  initial?: AssetFormValues;
}) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<ActionResult<{ id: string }>>(async (prev, form) => {
    const res = await saveAsset(prev, form);
    if (res.ok) {
      toast.success(res.message ?? "Saved");
      if (!initial?.id) router.push(`/assets/${res.data.id}`);
      else router.refresh();
    }
    return res;
  });
  const v = initial;
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      {v?.id ? <input type="hidden" name="assetId" value={v.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Asset tag" htmlFor="tag" hint="As on the sticker, e.g. LT-0042">
          <Input id="tag" name="tag" defaultValue={v?.tag} required maxLength={40} />
        </Field>
        <Field label="Category" htmlFor="categoryId">
          <NativeSelect id="categoryId" name="categoryId" defaultValue={v?.categoryId ?? ""} required>
            <option value="" disabled>
              Choose…
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.needsSerial ? " (serial needed)" : ""}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Name" htmlFor="name" hint="e.g. Dell Latitude 5440">
          <Input id="name" name="name" defaultValue={v?.name} required maxLength={120} />
        </Field>
        <Field label="Serial number" htmlFor="serialNo">
          <Input id="serialNo" name="serialNo" defaultValue={v?.serialNo} maxLength={60} />
        </Field>
        <Field label="Make" htmlFor="make">
          <Input id="make" name="make" defaultValue={v?.make} maxLength={60} />
        </Field>
        <Field label="Model" htmlFor="model">
          <Input id="model" name="model" defaultValue={v?.model} maxLength={80} />
        </Field>
        <Field label="Location" htmlFor="location">
          <Input id="location" name="location" defaultValue={v?.location} maxLength={80} />
        </Field>
        <Field label="Warranty until" htmlFor="warrantyUntil">
          <Input id="warrantyUntil" name="warrantyUntil" type="date" defaultValue={v?.warrantyUntil} />
        </Field>
        {v?.id ? null : (
          <Field label="Condition" htmlFor="condition">
            <NativeSelect id="condition" name="condition" defaultValue="new">
              <option value="new">New</option>
              <option value="good">Good</option>
              <option value="fair">Fair</option>
              <option value="damaged">Damaged</option>
            </NativeSelect>
          </Field>
        )}
      </div>
      <fieldset className="grid gap-4 rounded-md border p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium">Purchase (admins only)</legend>
        <Field label="Purchase date" htmlFor="purchaseDate">
          <Input id="purchaseDate" name="purchaseDate" type="date" defaultValue={v?.purchaseDate} />
        </Field>
        <Field label="Cost (₹)" htmlFor="cost">
          <Input id="cost" name="cost" inputMode="decimal" defaultValue={v?.cost} placeholder="54999.00" />
        </Field>
        <Field label="Vendor" htmlFor="vendor">
          <Input id="vendor" name="vendor" defaultValue={v?.vendor} maxLength={120} />
        </Field>
        <Field label="Invoice number" htmlFor="invoiceNo">
          <Input id="invoiceNo" name="invoiceNo" defaultValue={v?.invoiceNo} maxLength={60} />
        </Field>
      </fieldset>
      <Field label="Notes" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={v?.notes} maxLength={1000} />
      </Field>
      <FormError state={state} />
      <div>
        <SubmitButton pending={pending}>{v?.id ? "Save changes" : "Add to register"}</SubmitButton>
      </div>
    </form>
  );
}

export function ExportButton({ companyId }: { companyId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await exportAssets(companyId);
          if (res.ok) downloadText(res.data.csv, res.data.fileName);
          else toast.error(res.error);
        })
      }
    >
      <Download aria-hidden /> Export CSV
    </Button>
  );
}

// ---------------------------------------------------------------------------------------------------------
// One asset
// ---------------------------------------------------------------------------------------------------------

export function AssignForm({
  companyId,
  assetId,
  people,
  requests,
  today,
}: {
  companyId: string;
  assetId: string;
  people: Option[];
  requests: (Option & { employeeId: string })[];
  today: string;
}) {
  const [employeeId, setEmployeeId] = useState("");
  const [requestId, setRequestId] = useState("");
  const [assignedOn, setAssignedOn] = useState(today);
  const [expectedReturn, setExpectedReturn] = useState("");
  const [pending, run] = useRun();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {requests.length ? (
        <Field label="Fulfils a request" htmlFor="requestId" hint="Optional: approved requests for this category">
          <NativeSelect
            id="requestId"
            value={requestId}
            onChange={(e) => {
              setRequestId(e.target.value);
              const r = requests.find((x) => x.id === e.target.value);
              if (r) setEmployeeId(r.employeeId);
            }}
          >
            <option value="">None</option>
            {requests.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      ) : null}
      <Field label="Hand over to" htmlFor="employeeId">
        <NativeSelect id="employeeId" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
          <option value="">Choose a person…</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Handed over on" htmlFor="assignedOn">
        <Input id="assignedOn" type="date" value={assignedOn} onChange={(e) => setAssignedOn(e.target.value)} />
      </Field>
      <Field label="Expected return" htmlFor="expectedReturn" hint="Optional, e.g. for a loan">
        <Input
          id="expectedReturn"
          type="date"
          value={expectedReturn}
          onChange={(e) => setExpectedReturn(e.target.value)}
        />
      </Field>
      <div className="sm:col-span-2">
        <Button
          disabled={pending || !employeeId}
          onClick={() =>
            run(() => assignAsset(companyId, { assetId, employeeId, assignedOn, expectedReturn, requestId }))
          }
        >
          Hand over
        </Button>
      </div>
    </div>
  );
}

export function ReturnForm({
  companyId,
  assignmentId,
  wipeNeeded,
  today,
}: {
  companyId: string;
  assignmentId: string;
  wipeNeeded: boolean;
  today: string;
}) {
  const [returnedOn, setReturnedOn] = useState(today);
  const [condition, setCondition] = useState("");
  const [wiped, setWiped] = useState(false);
  const [notes, setNotes] = useState("");
  const [pending, run] = useRun();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Returned on" htmlFor="returnedOn">
        <Input id="returnedOn" type="date" value={returnedOn} onChange={(e) => setReturnedOn(e.target.value)} />
      </Field>
      <Field label="Condition on return" htmlFor="returnCondition">
        <NativeSelect id="returnCondition" value={condition} onChange={(e) => setCondition(e.target.value)}>
          <option value="">Choose…</option>
          <option value="good">Good</option>
          <option value="fair">Fair</option>
          <option value="damaged">Damaged</option>
        </NativeSelect>
      </Field>
      {wipeNeeded ? (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={wiped} onChange={(e) => setWiped(e.target.checked)} />
          Data has been wiped (otherwise it goes to repair until it is)
        </label>
      ) : null}
      <Field label="Notes" htmlFor="returnNotes">
        <Textarea id="returnNotes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
      </Field>
      <div className="sm:col-span-2">
        <Button
          disabled={pending || !condition}
          onClick={() =>
            run(() =>
              returnAsset(companyId, { assignmentId, returnedOn, condition, wiped: wipeNeeded ? wiped : true, notes }),
            )
          }
        >
          Record return
        </Button>
      </div>
    </div>
  );
}

const EVENTS_BY_STATUS: Record<string, { kind: string; label: string }[]> = {
  in_stock: [
    { kind: "repair_out", label: "Send for repair" },
    { kind: "wiped", label: "Data wiped" },
    { kind: "damaged", label: "Mark damaged" },
    { kind: "lost", label: "Mark lost" },
    { kind: "retired", label: "Retire" },
  ],
  assigned: [
    { kind: "damaged", label: "Mark damaged" },
    { kind: "lost", label: "Mark lost" },
  ],
  in_repair: [
    { kind: "wiped", label: "Data wiped" },
    { kind: "repair_in", label: "Back from repair" },
    { kind: "retired", label: "Retire" },
  ],
  lost: [
    { kind: "found", label: "Found" },
    { kind: "retired", label: "Retire" },
  ],
};

export function EventForm({ companyId, assetId, status }: { companyId: string; assetId: string; status: string }) {
  const options = EVENTS_BY_STATUS[status] ?? [];
  const [kind, setKind] = useState("");
  const [note, setNote] = useState("");
  const [cost, setCost] = useState("");
  const [reason, setReason] = useState("");
  const [pending, run] = useRun();
  if (!options.length) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="What happened" htmlFor="eventKind">
        <NativeSelect id="eventKind" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Choose…</option>
          {options.map((o) => (
            <option key={o.kind} value={o.kind}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {kind === "retired" ? (
        <Field label="Why" htmlFor="retiredReason">
          <NativeSelect id="retiredReason" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose…</option>
            <option value="sold">Sold</option>
            <option value="scrapped">Scrapped (e-waste)</option>
            <option value="donated">Donated</option>
            <option value="lost">Written off as lost</option>
          </NativeSelect>
        </Field>
      ) : kind === "repair_in" || kind === "repair_out" ? (
        <Field label="Cost (₹)" htmlFor="eventCost" hint="Optional">
          <Input id="eventCost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
        </Field>
      ) : null}
      <Field label="Note" htmlFor="eventNote">
        <Input id="eventNote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
      </Field>
      <div className="sm:col-span-2">
        <Button
          variant={kind === "retired" || kind === "lost" ? "destructive" : "default"}
          disabled={pending || !kind || (kind === "retired" && !reason)}
          onClick={() =>
            run(
              () => recordAssetEvent(companyId, { assetId, kind, note, cost, reason }),
              () => {
                setKind("");
                setNote("");
                setCost("");
              },
            )
          }
        >
          Record
        </Button>
      </div>
    </div>
  );
}

export function RecoveryForm({ companyId, assignmentId }: { companyId: string; assignmentId: string }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<ActionResult>(async (prev, form) => {
    const res = await proposeRecovery(prev, form);
    if (res.ok) {
      toast.success(res.message ?? "Proposed");
      router.refresh();
    }
    return res;
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <Field label="For" htmlFor="recKind">
        <NativeSelect id="recKind" name="kind" defaultValue="damage">
          <option value="damage">Damage</option>
          <option value="loss">Loss</option>
          <option value="not_returned">Not returned</option>
        </NativeSelect>
      </Field>
      <Field label="Actual loss (₹)" htmlFor="lossAmount" hint="Repair cost, or the written-down value">
        <Input id="lossAmount" name="lossAmount" inputMode="decimal" required />
      </Field>
      <Field label="Amount to recover (₹)" htmlFor="amount" hint="Never more than the loss">
        <Input id="amount" name="amount" inputMode="decimal" required />
      </Field>
      <Field label="How it was worked out" htmlFor="basis">
        <Input
          id="basis"
          name="basis"
          required
          maxLength={300}
          placeholder="Screen replacement quote from the vendor"
        />
      </Field>
      <FormError state={state} />
      <div className="sm:col-span-2">
        <SubmitButton pending={pending}>Propose recovery</SubmitButton>
        <p className="mt-2 text-xs text-muted-foreground">
          The employee is told and can respond before you decide. A deduction from wages also needs the payroll month to
          stay within the legal limits; payroll approval checks that.
        </p>
      </div>
    </form>
  );
}

export function DecideRecovery({
  companyId,
  recoveryId,
  month,
}: {
  companyId: string;
  recoveryId: string;
  month: string;
}) {
  const [note, setNote] = useState("");
  const [settle, setSettle] = useState<"payroll" | "final_settlement">("payroll");
  const [m, setM] = useState(month);
  const [pending, run] = useRun();
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Recover through" htmlFor={`settle-${recoveryId}`}>
          <NativeSelect
            id={`settle-${recoveryId}`}
            value={settle}
            onChange={(e) => setSettle(e.target.value as "payroll" | "final_settlement")}
          >
            <option value="payroll">Payroll deduction</option>
            <option value="final_settlement">Final settlement on exit</option>
          </NativeSelect>
        </Field>
        {settle === "payroll" ? (
          <Field label="Month" htmlFor={`month-${recoveryId}`}>
            <Input id={`month-${recoveryId}`} type="month" value={m} onChange={(e) => setM(e.target.value)} />
          </Field>
        ) : null}
      </div>
      <Field label="Note" htmlFor={`note-${recoveryId}`} hint="Required to waive; shown to the employee">
        <Input id={`note-${recoveryId}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
      <div className="flex gap-2">
        <Button
          disabled={pending || (settle === "payroll" && !m)}
          onClick={() =>
            run(() =>
              decideRecovery(companyId, {
                recoveryId,
                decision: "recover",
                note,
                month: settle === "payroll" ? m : "",
              }),
            )
          }
        >
          Recover
        </Button>
        <Button
          variant="outline"
          disabled={pending || note.trim().length < 3}
          onClick={() => run(() => decideRecovery(companyId, { recoveryId, decision: "waive", note }))}
        >
          Waive
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------------------------------------

export function AssetImportFlow({ companyId }: { companyId: string }) {
  const router = useRouter();
  const [csv, setCsv] = useState<string | null>(null);
  const [preview, setPreview] = useState<AssetImportPreview | null>(null);
  const [pending, start] = useTransition();

  async function onFile(file: File | undefined) {
    setPreview(null);
    if (!file) return;
    if (file.size > 2_000_000) return toast.error("The file is too large (max 2 MB).");
    const text = await file.text();
    setCsv(text);
    start(async () => {
      const res = await previewAssetImport(companyId, text);
      if (res.ok) setPreview(res.data);
      else toast.error(res.error);
    });
  }

  function commit() {
    if (!csv) return;
    start(async () => {
      const res = await commitAssetImport(companyId, csv);
      if (!res.ok) return void toast.error(res.error);
      if (res.data.errors.length) {
        setPreview((p) => (p ? { ...p, errors: res.data.errors } : p));
        return void toast.error("Nothing was imported. Fix the rows marked below.");
      }
      toast.success(res.message ?? "Imported");
      router.push("/assets");
    });
  }

  const errorsByRow = new Map<number, string[]>();
  for (const e of preview?.errors ?? [])
    errorsByRow.set(e.row, [...(errorsByRow.get(e.row) ?? []), `${e.field}: ${e.message}`]);

  return (
    <div className="grid gap-6">
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Upload a CSV</CardTitle>
          <CardDescription>
            Columns: {IMPORT_COLUMNS.join(", ")}. Category is the category code (e.g. laptop). Dates are YYYY-MM-DD. If
            any row has a problem, nothing is imported.{" "}
            <a className="underline" href="/assets/import/template" download>
              Download the template
            </a>
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Input
            type="file"
            accept=".csv,text/csv"
            aria-label="CSV file"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
        </CardContent>
      </Card>
      {preview ? (
        <div className="grid gap-3">
          <p className="text-sm">
            {preview.rows.length} rows ·{" "}
            {preview.errors.length ? (
              <span className="text-destructive">{errorsByRow.size} with problems</span>
            ) : (
              "no problems found"
            )}
          </p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Row</TableHead>
                  <TableHead>Tag</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Serial</TableHead>
                  <TableHead>Problems</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.rows.map((r, i) => (
                  <TableRow key={i} className={cn(errorsByRow.has(i + 1) && "bg-destructive/5")}>
                    <TableCell>{i + 1}</TableCell>
                    <TableCell>{r.tag}</TableCell>
                    <TableCell>{r.category}</TableCell>
                    <TableCell>{r.name}</TableCell>
                    <TableCell>{r.serial_no}</TableCell>
                    <TableCell className="text-destructive">{errorsByRow.get(i + 1)?.join("; ")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div>
            <Button disabled={pending || preview.errors.length > 0} onClick={commit}>
              Import {preview.rows.length} assets
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Settings and categories
// ---------------------------------------------------------------------------------------------------------

export function AssetSettingsForm({
  companyId,
  responseDays,
  warrantyDays,
}: {
  companyId: string;
  responseDays: number;
  warrantyDays: number;
}) {
  const [r, setR] = useState(String(responseDays));
  const [w, setW] = useState(String(warrantyDays));
  const [pending, run] = useRun();
  return (
    <div className="grid max-w-md gap-4">
      <Field label="Days an employee has to respond to a recovery" htmlFor="respDays">
        <Input id="respDays" type="number" min={1} max={30} value={r} onChange={(e) => setR(e.target.value)} />
      </Field>
      <Field label="Warn this many days before a warranty ends" htmlFor="warDays" hint="0 turns the warning off">
        <Input id="warDays" type="number" min={0} max={180} value={w} onChange={(e) => setW(e.target.value)} />
      </Field>
      <div>
        <Button
          disabled={pending}
          onClick={() =>
            run(() => saveAssetSettings(companyId, { recoveryResponseDays: Number(r), warrantyNoticeDays: Number(w) }))
          }
        >
          Save
        </Button>
      </div>
    </div>
  );
}

export interface CategoryRow {
  id: string | null;
  code: string;
  name: string;
  needsSerial: boolean;
  returnable: boolean;
  wipeOnReturn: boolean;
  perquisiteFlag: "none" | "review";
  active: boolean;
}

export function CategoryEditor({ companyId, row }: { companyId: string; row: CategoryRow }) {
  const [v, setV] = useState(row);
  const [pending, run] = useRun();
  const set = <K extends keyof CategoryRow>(k: K, value: CategoryRow[K]) => setV((x) => ({ ...x, [k]: value }));
  const box = (k: "needsSerial" | "returnable" | "wipeOnReturn" | "active", label: string) => (
    <label className="flex items-center gap-1.5 text-sm">
      <input type="checkbox" checked={v[k]} onChange={(e) => set(k, e.target.checked)} />
      {label}
    </label>
  );
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
      {row.id ? (
        <code className="w-24 text-xs text-muted-foreground">{row.code}</code>
      ) : (
        <Input
          aria-label="Code"
          className="w-28"
          placeholder="code"
          value={v.code}
          onChange={(e) => set("code", e.target.value)}
        />
      )}
      <Input
        aria-label="Name"
        className="w-44"
        value={v.name}
        onChange={(e) => set("name", e.target.value)}
        placeholder="Name"
      />
      {box("needsSerial", "Serial needed")}
      {box("returnable", "Returnable")}
      {box("wipeOnReturn", "Wipe on return")}
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          checked={v.perquisiteFlag === "review"}
          onChange={(e) => set("perquisiteFlag", e.target.checked ? "review" : "none")}
        />
        Perquisite review
      </label>
      {box("active", "Active")}
      <Button
        size="sm"
        disabled={pending}
        className="ml-auto"
        onClick={() => run(() => saveCategory(companyId, row.id, v))}
      >
        {row.id ? "Save" : "Add"}
      </Button>
    </div>
  );
}
