import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireAttendancePage } from "@/features/attendance/page";

import { AttendanceSettingsForm } from "./settings-client";

export const metadata: Metadata = { title: "Attendance settings" };

export default async function AttendanceSettingsPage() {
  const { company, settings, canWrite } = await requireAttendancePage("attendance.manage", "/settings/attendance");
  return (
    <>
      <PageHeader
        title="Attendance"
        description="Whether this company uses punches from devices or files, and how a day is judged."
      />
      <AttendanceSettingsForm
        companyId={company.id}
        readOnly={!canWrite}
        settings={{
          attendance_mode: settings.attendance_mode,
          day_start_time: settings.day_start_time.slice(0, 5),
          full_day_minutes: settings.full_day_minutes,
          half_day_minutes: settings.half_day_minutes,
          grace_minutes: settings.grace_minutes,
        }}
      />
    </>
  );
}
