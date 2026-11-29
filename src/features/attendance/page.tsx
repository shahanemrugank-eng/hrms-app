import "server-only";

import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import type { Capability } from "@/lib/capabilities";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

export type AttendanceSettings = Database["public"]["Tables"]["attendance_settings"]["Row"];

/** A page of the attendance module: the capability check, plus the company's settings. */
export async function requireAttendancePage(capability: Capability, path: string) {
  const { session, company } = await requireCompanyPage(capability, path);
  const supabase = await createClient();
  const { data: settings } = await supabase
    .from("attendance_settings")
    .select("*")
    .eq("company_id", company.id)
    .single();
  return {
    session,
    company,
    supabase,
    settings: settings!,
    enabled: settings?.attendance_mode === "punches",
    isAdmin: canView(company, "attendance.manage"),
    canWrite: !company.supportMode && company.role === "admin",
  };
}

/** Shown instead of the page while the company records time only. */
export function AttendanceOff({ isAdmin }: { isAdmin: boolean }) {
  return (
    <>
      <PageHeader title="Attendance" />
      <EmptyState
        title="Attendance is off"
        description={
          isAdmin
            ? "This company records time with timesheets only. Turn on punches to import device files or connect devices."
            : "This company records time with timesheets only."
        }
        action={
          isAdmin ? (
            <Button asChild>
              <Link href="/settings/attendance">Attendance settings</Link>
            </Button>
          ) : undefined
        }
      />
    </>
  );
}
