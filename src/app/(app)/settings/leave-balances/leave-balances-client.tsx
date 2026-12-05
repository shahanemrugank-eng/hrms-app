"use client";

import { useActionState, useTransition } from "react";
import { toast } from "sonner";

import { Field, FormError, SubmitButton, useActionToast } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { adjustBalance, runLeaveJobs } from "@/features/leave/actions";

export function AdjustForm({
  companyId,
  year,
  people,
  types,
}: {
  companyId: string;
  year: number;
  people: { id: string; label: string }[];
  types: { id: string; code: string; name: string }[];
}) {
  const [state, action] = useActionState(adjustBalance, null);
  useActionToast(state?.ok ? state : null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Adjust a balance</CardTitle>
        <CardDescription>Adds a ledger entry with your note. Balances are never edited directly.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="year" value={year} />
          <Field label="Person" htmlFor="adj-person">
            <NativeSelect id="adj-person" name="employeeId" defaultValue="" required>
              <option value="" disabled>
                Choose…
              </option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Leave type" htmlFor="adj-type">
            <NativeSelect id="adj-type" name="leaveTypeId" defaultValue={types[0]?.id ?? ""}>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code})
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Days (+ or −)" htmlFor="adj-delta" hint="Whole or half days, e.g. 2 or -0.5">
            <Input id="adj-delta" name="delta" type="number" step="0.5" required />
          </Field>
          <Field label="Note (required)" htmlFor="adj-note">
            <Input id="adj-note" name="note" required minLength={3} maxLength={500} />
          </Field>
          <div className="grid gap-2 sm:col-span-2">
            <FormError state={state} />
            <div>
              <SubmitButton pendingLabel="Saving…">Add adjustment</SubmitButton>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function RunJobs({ companyId, closingYear }: { companyId: string; closingYear: number }) {
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Credits and year end</CardTitle>
        <CardDescription>
          These run automatically every night. Running them again never credits twice, so it is safe after changing a
          leave type or adding people.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await runLeaveJobs(companyId, closingYear);
              if (res.ok) toast.success(res.message ?? "Done");
              else toast.error(res.error);
            })
          }
        >
          Run credits now
        </Button>
      </CardContent>
    </Card>
  );
}

export function BalanceTable({
  types,
  rows,
}: {
  types: { id: string; code: string }[];
  rows: { id: string; name: string; code: string; balances: Record<string, number> }[];
}) {
  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Person</TableHead>
            {types.map((t) => (
              <TableHead key={t.id} className="text-right">
                {t.code}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell>
                {r.name} <span className="text-xs text-muted-foreground">{r.code}</span>
              </TableCell>
              {types.map((t) => (
                <TableCell
                  key={t.id}
                  className={`text-right tabular-nums ${(r.balances[t.id] ?? 0) < 0 ? "text-destructive" : ""}`}
                >
                  {r.balances[t.id] ?? 0}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
