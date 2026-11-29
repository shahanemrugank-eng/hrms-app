"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { formatMinutes, parseDuration } from "@/features/time/duration";
import { requestCorrection, saveWeek, submitWeek, withdrawWeek } from "@/features/time/actions";
import { addDays, dayOfWeek, formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

export interface GridRow {
  key: string; // "task:<id>" | "cat:<id>"
  label: string;
  sub?: string;
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  returned: "Returned",
};

export function WeekGrid({
  companyId,
  week,
  thisWeek,
  today,
  initialDay,
  readOnly,
  sheet,
  rows: initialRows,
  lastWeekRows,
  options,
  cells,
  expected,
  dayLabels,
  correction,
}: {
  companyId: string;
  week: string;
  thisWeek: string;
  today: string;
  initialDay?: string;
  readOnly: boolean;
  sheet: { id: string; status: string; decision_note: string | null; correction_open: boolean } | null;
  rows: GridRow[];
  lastWeekRows: GridRow[];
  options: GridRow[];
  cells: { key: string; date: string; minutes: number; note: string | null }[];
  expected: { date: string; minutes: number }[];
  dayLabels: { date: string; label: string }[];
  correction: { id: string; status: string } | null;
}) {
  const router = useRouter();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const status = sheet?.status ?? "draft";
  const weekEditable = !readOnly && (status === "draft" || status === "returned");
  const dayEditable = (d: string) =>
    weekEditable && d <= today && (d >= addDays(today, -7) || !!sheet?.correction_open);
  const needsCorrection =
    !readOnly && (status === "approved" || days.some((d) => d < addDays(today, -7) && !sheet?.correction_open));

  const [rows, setRows] = useState<GridRow[]>(initialRows);
  const original = useMemo(() => new Map(cells.map((c) => [`${c.key}|${c.date}`, c.minutes])), [cells]);
  const [values, setValues] = useState<Map<string, string>>(
    () => new Map(cells.map((c) => [`${c.key}|${c.date}`, formatMinutes(c.minutes)])),
  );
  const [day, setDay] = useState(
    initialDay && days.includes(initialDay) ? initialDay : days.includes(today) ? today : days[0]!,
  );
  const [adding, setAdding] = useState("");
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  const minutesOf = (k: string) => parseDuration(values.get(k) ?? "");
  const invalid = [...values.entries()].filter(([, v]) => parseDuration(v) === null).map(([k]) => k);
  const changed = [...values.entries()].filter(([k, v]) => {
    const m = parseDuration(v);
    return m !== null && m !== (original.get(k) ?? 0);
  });
  const dayTotal = (d: string) => rows.reduce((s, r) => s + (minutesOf(`${r.key}|${d}`) ?? 0), 0);
  const rowTotal = (r: GridRow) => days.reduce((s, d) => s + (minutesOf(`${r.key}|${d}`) ?? 0), 0);
  const exp = new Map(expected.map((e) => [e.date, e.minutes]));
  const labels = new Map<string, string>();
  for (const l of dayLabels) labels.set(l.date, labels.has(l.date) ? `${labels.get(l.date)}, ${l.label}` : l.label);
  const weekTotal = days.reduce((s, d) => s + dayTotal(d), 0);
  const weekExpected = days.reduce((s, d) => s + (exp.get(d) ?? 0), 0);

  function setCell(k: string, v: string) {
    setValues((m) => new Map(m).set(k, v));
  }

  async function save(): Promise<string | null> {
    if (invalid.length) {
      toast.error("Fix the highlighted cells (use 2:30, 2.5 or 150m).");
      return null;
    }
    const payload = changed.map(([k, v]) => {
      const [key, date] = k.split("|") as [string, string];
      const [kind, id] = key.split(":") as [string, string];
      return { [kind === "task" ? "task_id" : "category_id"]: id, work_date: date, minutes: parseDuration(v) ?? 0 };
    });
    const res = await saveWeek(companyId, week, payload);
    if (!res.ok) {
      toast.error(res.error);
      return null;
    }
    return res.data.timesheetId;
  }

  function onSave() {
    start(async () => {
      if (await save()) {
        toast.success("Saved");
        router.refresh();
      }
    });
  }

  function onSubmit() {
    start(async () => {
      const id = await save();
      if (!id) return;
      const res = await submitWeek(companyId, id);
      if (res.ok) toast.success(res.message ?? "Submitted");
      else toast.error(res.error);
      router.refresh();
    });
  }

  function addRow(key: string) {
    const row = options.find((o) => o.key === key) ?? lastWeekRows.find((o) => o.key === key);
    if (row && !rows.some((r) => r.key === key)) setRows((rs) => [...rs, row]);
    setAdding("");
  }

  const cellInput = (r: GridRow, d: string, className?: string) => {
    const k = `${r.key}|${d}`;
    const editable = dayEditable(d);
    const bad = invalid.includes(k);
    return editable ? (
      <Input
        aria-label={`${r.label}, ${DAY[dayOfWeek(d)]} ${d.slice(8)}`}
        value={values.get(k) ?? ""}
        onChange={(e) => setCell(k, e.target.value)}
        inputMode="decimal"
        placeholder="–"
        aria-invalid={bad}
        className={cn("h-8 px-1 text-center tabular-nums", className)}
      />
    ) : (
      <span className="block text-center tabular-nums text-muted-foreground">
        {formatMinutes(minutesOf(k) ?? 0, "–")}
      </span>
    );
  };

  const prev = addDays(week, -7);
  const next = addDays(week, 7);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="icon" aria-label="Previous week">
          <Link href={`/time?week=${prev}`}>
            <ChevronLeft />
          </Link>
        </Button>
        <h2 className="text-lg font-semibold">Week of {formatDate(week)}</h2>
        {week < thisWeek ? (
          <Button asChild variant="outline" size="icon" aria-label="Next week">
            <Link href={`/time?week=${next}`}>
              <ChevronRight />
            </Link>
          </Button>
        ) : null}
        <StatusBadge status={status === "returned" ? "rejected" : status} label={STATUS_LABEL[status]} />
        <div className="ml-auto flex flex-wrap gap-2">
          {weekEditable && lastWeekRows.some((r) => !rows.some((x) => x.key === r.key)) ? (
            <Button variant="outline" onClick={() => lastWeekRows.forEach((r) => addRow(r.key))}>
              <Copy /> Copy last week&apos;s rows
            </Button>
          ) : null}
          {weekEditable ? (
            <>
              <Button
                variant="outline"
                disabled={pending || (changed.length === 0 && invalid.length === 0)}
                onClick={onSave}
              >
                Save
              </Button>
              <Button disabled={pending} onClick={onSubmit}>
                {pending ? <Loader2 className="animate-spin" /> : null} Submit week
              </Button>
            </>
          ) : null}
          {!readOnly && status === "submitted" && sheet ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await withdrawWeek(companyId, sheet.id);
                  if (res.ok) toast.success(res.message ?? "Withdrawn");
                  else toast.error(res.error);
                  router.refresh();
                })
              }
            >
              Withdraw
            </Button>
          ) : null}
        </div>
      </div>

      {status === "returned" && sheet?.decision_note ? (
        <p role="status" className="rounded-md bg-destructive/10 p-3 text-sm">
          Returned: “{sheet.decision_note}”
        </p>
      ) : null}
      {sheet?.correction_open ? (
        <p role="status" className="rounded-md bg-warning/15 p-3 text-sm">
          Correction approved: you can edit this week, then submit it again.
        </p>
      ) : null}

      {/* Desktop: the week grid */}
      <div className="hidden overflow-x-auto rounded-md border md:block">
        <table className="w-full min-w-[720px] text-sm">
          <caption className="sr-only">Time for the week of {formatDate(week)}</caption>
          <thead>
            <tr className="border-b">
              <th scope="col" className="p-2 text-left font-medium">
                Task / category
              </th>
              {days.map((d) => (
                <th
                  key={d}
                  scope="col"
                  className={cn(
                    "w-20 p-2 text-center font-medium",
                    d === today && "bg-accent",
                    (exp.get(d) ?? 0) === 0 && "text-muted-foreground",
                  )}
                >
                  {DAY[dayOfWeek(d)]} {Number(d.slice(8))}
                </th>
              ))}
              <th scope="col" className="w-20 p-2 text-right font-medium">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b">
                <th scope="row" className="p-2 text-left font-normal">
                  {r.sub ? <span className="mr-1 font-mono text-xs text-muted-foreground">{r.sub}</span> : null}
                  {r.label}
                </th>
                {days.map((d) => (
                  <td key={d} className={cn("p-1", d === today && "bg-accent/50")}>
                    {cellInput(r, d)}
                  </td>
                ))}
                <td className="p-2 text-right tabular-nums">{formatMinutes(rowTotal(r), "–")}</td>
              </tr>
            ))}
            {weekEditable ? (
              <tr className="border-b">
                <td colSpan={9} className="p-2">
                  <AddRow
                    options={options.filter((o) => !rows.some((r) => r.key === o.key))}
                    value={adding}
                    onChange={addRow}
                  />
                </td>
              </tr>
            ) : null}
          </tbody>
          <tfoot className="text-xs">
            <tr>
              <th scope="row" className="p-2 text-left font-medium">
                Logged
              </th>
              {days.map((d) => (
                <td key={d} className="p-2 text-center font-medium tabular-nums">
                  {formatMinutes(dayTotal(d), "0:00")}
                </td>
              ))}
              <td className="p-2 text-right font-medium tabular-nums">{formatMinutes(weekTotal, "0:00")}</td>
            </tr>
            <tr className="text-muted-foreground">
              <th scope="row" className="p-2 text-left font-normal">
                Expected
              </th>
              {days.map((d) => (
                <td key={d} className="p-2 text-center tabular-nums">
                  {formatMinutes(exp.get(d) ?? 0, "off")}
                  {labels.get(d) ? <span className="block truncate text-[10px]">{labels.get(d)}</span> : null}
                  {d <= today && (exp.get(d) ?? 0) > 0 ? (
                    dayTotal(d) < (exp.get(d) ?? 0) ? (
                      <AlertTriangle className="mx-auto size-3 text-warning" aria-label="Under expected" />
                    ) : (
                      <Check className="mx-auto size-3 text-success" aria-label="Complete" />
                    )
                  ) : null}
                </td>
              ))}
              <td className="p-2 text-right tabular-nums">{formatMinutes(weekExpected, "0:00")}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Phone: one day at a time */}
      <div className="grid gap-3 md:hidden">
        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Day">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={d === day}
              onClick={() => setDay(d)}
              className={cn(
                "min-w-12 rounded-md border px-2 py-1 text-xs",
                d === day ? "border-primary bg-primary text-primary-foreground" : "",
              )}
            >
              {DAY[dayOfWeek(d)]}
              <span className="block font-medium">{Number(d.slice(8))}</span>
            </button>
          ))}
        </div>
        <p className="text-sm">
          Logged <strong className="tabular-nums">{formatMinutes(dayTotal(day), "0:00")}</strong> of{" "}
          <span className="tabular-nums">{formatMinutes(exp.get(day) ?? 0, "0:00")}</span> expected
          {labels.get(day) ? <span className="text-muted-foreground"> ({labels.get(day)})</span> : null}
        </p>
        <ul className="divide-y rounded-md border">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center gap-3 p-3">
              <span className="min-w-0 flex-1 text-sm">
                {r.sub ? <span className="mr-1 font-mono text-xs text-muted-foreground">{r.sub}</span> : null}
                {r.label}
              </span>
              <span className="w-20">{cellInput(r, day)}</span>
            </li>
          ))}
        </ul>
        {weekEditable ? (
          <AddRow
            options={options.filter((o) => !rows.some((r) => r.key === o.key))}
            value={adding}
            onChange={addRow}
          />
        ) : null}
        <p className="text-sm text-muted-foreground">
          Week: {formatMinutes(weekTotal, "0:00")} of {formatMinutes(weekExpected, "0:00")}
        </p>
      </div>

      {weekTotal < weekExpected && status !== "approved" ? (
        <p className="text-sm text-muted-foreground">
          <AlertTriangle className="mr-1 inline size-4 text-warning" aria-hidden />
          {formatMinutes(weekExpected - weekTotal)} under the expected hours. This is a warning only: you can still
          submit.
        </p>
      ) : null}

      {needsCorrection ? (
        <section className="grid max-w-xl gap-2 rounded-md border p-4">
          <h3 className="text-sm font-semibold">Need to change this week?</h3>
          {correction?.status === "submitted" ? (
            <p className="text-sm text-muted-foreground">Your correction request is waiting for approval.</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {status === "approved" ? "Approved weeks are locked." : "Days older than 7 days are locked."} Ask your
                approver to reopen it.
              </p>
              <Textarea
                aria-label="What needs correcting"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
              />
              <div>
                <Button
                  variant="outline"
                  disabled={pending || reason.trim().length < 5}
                  onClick={() =>
                    start(async () => {
                      const res = await requestCorrection(companyId, week, reason);
                      if (res.ok) {
                        toast.success(res.message ?? "Requested");
                        setReason("");
                      } else toast.error(res.error);
                      router.refresh();
                    })
                  }
                >
                  Request correction
                </Button>
              </div>
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}

function AddRow({ options, value, onChange }: { options: GridRow[]; value: string; onChange: (key: string) => void }) {
  const tasks = options.filter((o) => o.key.startsWith("task:"));
  const cats = options.filter((o) => o.key.startsWith("cat:"));
  return (
    <NativeSelect
      aria-label="Add a row"
      className="max-w-sm"
      value={value}
      onChange={(e) => e.target.value && onChange(e.target.value)}
    >
      <option value="">+ Add a task or category…</option>
      {tasks.length ? (
        <optgroup label="Tasks">
          {tasks.map((o) => (
            <option key={o.key} value={o.key}>
              {o.sub ? `${o.sub} · ` : ""}
              {o.label}
            </option>
          ))}
        </optgroup>
      ) : null}
      <optgroup label="Other">
        {cats.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </optgroup>
    </NativeSelect>
  );
}
