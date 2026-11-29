"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { Field, FormError, SubmitButton, useActionToast } from "@/components/shared/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { deleteWorkWeek, saveWorkWeek, setDefaultWorkWeek } from "@/features/calendar/actions";

export interface WorkWeek {
  id: string;
  name: string;
  weekly_offs: Record<string, "all" | number[]>;
  hours_per_day: number;
  is_default: boolean;
  people?: number;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORD = ["1st", "2nd", "3rd", "4th", "5th"];

export function describeOffs(offs: WorkWeek["weekly_offs"]): string {
  const parts = Object.entries(offs)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([d, v]) => (v === "all" ? DAYS[Number(d)] : `${v.map((n) => ORD[n - 1]).join(" & ")} ${DAYS[Number(d)]}`));
  return parts.length ? `Off: ${parts.join(", ")}` : "No weekly offs";
}

function DayRow({ day, value }: { day: number; value: "all" | number[] | undefined }) {
  const [mode, setMode] = useState(value === "all" ? "all" : Array.isArray(value) ? "some" : "work");
  return (
    <div className="grid gap-2 border-b py-2 last:border-0 sm:grid-cols-[8rem_12rem_1fr] sm:items-center">
      <span className="text-sm font-medium">{DAYS[day]}</span>
      <NativeSelect
        name={`day_${day}`}
        value={mode}
        onChange={(e) => setMode(e.target.value)}
        aria-label={`${DAYS[day]}`}
      >
        <option value="work">Working day</option>
        <option value="all">Off every week</option>
        <option value="some">Off some weeks</option>
      </NativeSelect>
      {mode === "some" ? (
        <div className="flex flex-wrap gap-3 text-sm">
          {ORD.map((o, i) => (
            <label key={o} className="flex items-center gap-1">
              <input
                type="checkbox"
                name={`weeks_${day}`}
                value={i + 1}
                defaultChecked={Array.isArray(value) ? value.includes(i + 1) : i === 1 || i === 3}
                aria-label={`${o} ${DAYS[day]} off`}
              />
              {o}
            </label>
          ))}
        </div>
      ) : (
        <span />
      )}
    </div>
  );
}

function WeekForm({ companyId, week, onDone }: { companyId: string; week?: WorkWeek; onDone?: () => void }) {
  const [state, action] = useActionState(saveWorkWeek, null);
  useActionToast(state?.ok ? state : null);
  useEffect(() => {
    if (state?.ok) onDone?.();
  }, [state, onDone]);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="id" value={week?.id ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor={`ww-name-${week?.id ?? "new"}`}>
          <Input id={`ww-name-${week?.id ?? "new"}`} name="name" defaultValue={week?.name} required />
        </Field>
        <Field label="Hours per day" htmlFor={`ww-hours-${week?.id ?? "new"}`}>
          <Input
            id={`ww-hours-${week?.id ?? "new"}`}
            name="hours_per_day"
            type="number"
            step="0.25"
            min="0.25"
            max="24"
            defaultValue={week?.hours_per_day ?? 8}
            required
          />
        </Field>
      </div>
      <div>
        {DAYS.map((_, d) => (
          <DayRow
            key={d}
            day={d}
            value={week?.weekly_offs[String(d)] ?? (week ? undefined : d === 0 ? "all" : d === 6 ? [2, 4] : undefined)}
          />
        ))}
      </div>
      <FormError state={state} />
      <div>
        <SubmitButton pendingLabel="Saving…">{week ? "Save" : "Add work week"}</SubmitButton>
      </div>
    </form>
  );
}

export function WorkWeeks({ companyId, weeks, readOnly }: { companyId: string; weeks: WorkWeek[]; readOnly: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  const run = (p: Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const res = await p;
      if (res.ok) toast.success(res.message ?? "Saved");
      else toast.error(res.error);
    });

  return (
    <div className="grid max-w-3xl gap-6">
      {weeks.map((w) => (
        <Card key={w.id}>
          <CardHeader className="flex flex-row flex-wrap items-center gap-2">
            <CardTitle className="flex-1">
              {w.name} {w.is_default ? <Badge variant="secondary">Default</Badge> : null}
            </CardTitle>
            {readOnly ? null : (
              <>
                {!w.is_default ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => run(setDefaultWorkWeek(companyId, w.id))}
                  >
                    Make default
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => setEditing(editing === w.id ? null : w.id)}>
                  {editing === w.id ? "Close" : "Edit"}
                </Button>
                {!w.is_default ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending || (w.people ?? 0) > 0}
                    onClick={async () => {
                      if (await confirm({ title: `Remove ${w.name}?`, destructive: true, confirmLabel: "Remove" }))
                        run(deleteWorkWeek(companyId, w.id));
                    }}
                  >
                    Remove
                  </Button>
                ) : null}
              </>
            )}
          </CardHeader>
          <CardContent className="grid gap-4">
            <p className="text-sm text-muted-foreground">
              {describeOffs(w.weekly_offs)} · {w.hours_per_day} h/day · {w.people ?? 0} people assigned
            </p>
            {editing === w.id ? <WeekForm companyId={companyId} week={w} onDone={() => setEditing(null)} /> : null}
          </CardContent>
        </Card>
      ))}
      {readOnly ? null : (
        <Card>
          <CardHeader>
            <CardTitle>New work week</CardTitle>
          </CardHeader>
          <CardContent>
            <WeekForm companyId={companyId} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
