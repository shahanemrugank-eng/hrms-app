"use client";

import { useActionState, useTransition } from "react";
import { toast } from "sonner";

import { Field, FormError, SubmitButton, useActionToast } from "@/components/shared/form";
import { EmptyState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addHoliday, deleteHoliday } from "@/features/calendar/actions";
import { dayOfWeek, formatDate } from "@/lib/dates";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function HolidayList({
  companyId,
  year,
  holidays,
  canManage,
}: {
  companyId: string;
  year: number;
  holidays: { id: string; date: string; name: string; state: string | null }[];
  canManage: boolean;
}) {
  const [state, action] = useActionState(addHoliday, null);
  useActionToast(state?.ok ? state : null);
  const [pending, start] = useTransition();

  return (
    <div className="grid max-w-2xl gap-6">
      {canManage ? (
        <form
          action={action}
          className="grid gap-3 rounded-md border p-4 sm:grid-cols-[10rem_1fr_6rem_auto] sm:items-end"
        >
          <input type="hidden" name="companyId" value={companyId} />
          <Field label="Date" htmlFor="h-date">
            <Input id="h-date" name="date" type="date" min={`${year}-01-01`} max={`${year}-12-31`} required />
          </Field>
          <Field label="Name" htmlFor="h-name">
            <Input id="h-name" name="name" required />
          </Field>
          <Field label="State" htmlFor="h-state">
            <Input id="h-state" name="state" maxLength={2} placeholder="All" />
          </Field>
          <SubmitButton>Add</SubmitButton>
          <div className="sm:col-span-4">
            <FormError state={state} />
          </div>
        </form>
      ) : null}
      {holidays.length === 0 ? (
        <EmptyState title={`No holidays in ${year}`} />
      ) : (
        <ul className="divide-y rounded-md border">
          {holidays.map((h) => (
            <li key={h.id} className="flex items-center gap-3 p-3 text-sm">
              <span className="w-28 shrink-0 font-medium">{formatDate(h.date)}</span>
              <span className="w-10 text-muted-foreground">{WEEKDAYS[dayOfWeek(h.date)]}</span>
              <span className="min-w-0 flex-1 truncate">{h.name}</span>
              <Badge variant={h.state ? "outline" : "secondary"}>{h.state ?? "All"}</Badge>
              {canManage ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  aria-label={`Remove ${h.name}`}
                  onClick={() =>
                    start(async () => {
                      const res = await deleteHoliday(companyId, h.id);
                      if (res.ok) toast.success(res.message ?? "Removed");
                      else toast.error(res.error);
                    })
                  }
                >
                  Remove
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
