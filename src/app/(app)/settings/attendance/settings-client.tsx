"use client";

import { Field, FormError, SubmitButton, useActionToast, useFormAction } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { saveAttendanceSettings } from "@/features/attendance/actions";

export function AttendanceSettingsForm({
  companyId,
  readOnly,
  settings,
}: {
  companyId: string;
  readOnly: boolean;
  settings: {
    attendance_mode: string;
    day_start_time: string;
    full_day_minutes: number;
    half_day_minutes: number;
    grace_minutes: number;
  };
}) {
  const [state, onSubmit, pending] = useFormAction(saveAttendanceSettings);
  useActionToast(state);
  return (
    <form onSubmit={onSubmit} className="grid max-w-2xl gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      <fieldset disabled={readOnly} className="grid gap-4">
        <Field
          label="Attendance"
          htmlFor="att-mode"
          hint="Timesheets record what people work on either way. Punches add presence from devices or files."
        >
          <NativeSelect id="att-mode" name="attendance_mode" defaultValue={settings.attendance_mode}>
            <option value="timesheet_only">Timesheets only (attendance hidden)</option>
            <option value="punches">Punches from devices or file imports</option>
          </NativeSelect>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Day starts at"
            htmlFor="att-start"
            hint="Punches before this time count for the previous day. For night shifts, choose a time between shifts (e.g. 12:00)."
          >
            <Input id="att-start" name="day_start_time" type="time" required defaultValue={settings.day_start_time} />
          </Field>
          <Field label="Grace (minutes)" htmlFor="att-grace" hint="A day this much short of the target still counts.">
            <Input
              id="att-grace"
              name="grace_minutes"
              type="number"
              min={0}
              max={240}
              required
              defaultValue={settings.grace_minutes}
            />
          </Field>
          <Field label="Full day (minutes)" htmlFor="att-full" hint="First in to last out. 480 = 8 hours.">
            <Input
              id="att-full"
              name="full_day_minutes"
              type="number"
              min={60}
              max={1440}
              required
              defaultValue={settings.full_day_minutes}
            />
          </Field>
          <Field label="Half day (minutes)" htmlFor="att-half" hint="Below this, the day is short.">
            <Input
              id="att-half"
              name="half_day_minutes"
              type="number"
              min={30}
              max={1440}
              required
              defaultValue={settings.half_day_minutes}
            />
          </Field>
        </div>
        <p className="text-sm text-muted-foreground">
          Changing the day start or the thresholds recalculates this month and last month. A missing or short day is
          never an absence by itself: an admin reviews it.
        </p>
      </fieldset>
      {readOnly ? null : (
        <div className="flex items-center gap-3">
          <SubmitButton pending={pending} pendingLabel="Saving…">
            Save
          </SubmitButton>
          <FormError state={state} />
        </div>
      )}
    </form>
  );
}
