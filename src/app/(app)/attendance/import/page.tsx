import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AttendanceOff, requireAttendancePage } from "@/features/attendance/page";
import type { Mapping } from "@/features/attendance/parse";
import { formatDateTime } from "@/lib/dates";

import { AttendanceTabs } from "../attendance-tabs";
import { ImportWizard, Templates } from "./import-client";

export const metadata: Metadata = { title: "Import punches" };

export default async function ImportPage() {
  const { company, supabase, enabled, isAdmin, canWrite } = await requireAttendancePage(
    "attendance.manage",
    "/attendance/import",
  );
  if (!enabled) return <AttendanceOff isAdmin={isAdmin} />;
  const [{ data: templates }, { data: devices }, { data: imports }] = await Promise.all([
    supabase
      .from("import_templates")
      .select("id, name, file_type, column_mapping, date_format, active")
      .eq("company_id", company.id)
      .order("name"),
    supabase.from("attendance_devices").select("id, name").eq("company_id", company.id).order("name"),
    supabase
      .from("punch_imports")
      .select("id, file_name, created_at, rows_total, rows_added, rows_duplicate, rows_failed, status")
      .eq("company_id", company.id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const tpl = (templates ?? []).map((t) => ({ ...t, column_mapping: t.column_mapping as unknown as Mapping }));

  return (
    <>
      <PageHeader
        title="Attendance"
        description="Import punches from any device that exports CSV or Excel. Re-importing a file adds only new punches."
      />
      <AttendanceTabs current="import" team admin />
      <div className="grid gap-10">
        {canWrite ? (
          <ImportWizard
            companyId={company.id}
            templates={tpl.filter((t) => t.active).map((t) => ({ id: t.id, name: t.name, fileType: t.file_type }))}
            devices={devices ?? []}
          />
        ) : null}

        <Templates companyId={company.id} canWrite={canWrite} templates={tpl} />

        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Recent imports</h2>
          {imports?.length ? (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>File</TableHead>
                    <TableHead>When</TableHead>
                    <TableHead className="text-right">Rows</TableHead>
                    <TableHead className="text-right">Added</TableHead>
                    <TableHead className="text-right">Already there</TableHead>
                    <TableHead className="text-right">Failed</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {imports.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell className="font-medium">{i.file_name}</TableCell>
                      <TableCell>{formatDateTime(new Date(i.created_at), company.timezone)}</TableCell>
                      <TableCell className="text-right tabular-nums">{i.rows_total}</TableCell>
                      <TableCell className="text-right tabular-nums">{i.rows_added}</TableCell>
                      <TableCell className="text-right tabular-nums">{i.rows_duplicate}</TableCell>
                      <TableCell className="text-right tabular-nums">{i.rows_failed}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No imports yet.</p>
          )}
        </section>
      </div>
    </>
  );
}
