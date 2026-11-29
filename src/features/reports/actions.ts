"use server";

import { z } from "zod";

import { fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requireCapability } from "@/lib/auth/require";
import { decryptPii } from "@/lib/crypto/pii";
import { toCsv } from "@/lib/csv";

import { loadReport, REPORTS, type ReportKind } from "./data";

const params = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  year: z.number().int().min(2000).max(2100),
  month: z.string().regex(/^\d{4}-\d{2}$/),
});

/** A report as CSV (every cell neutralised). Exports are recorded in the audit log. */
export async function exportReport(
  companyId: string,
  kind: ReportKind,
  p: z.infer<typeof params>,
): Promise<ActionResult<{ csv: string; fileName: string }>> {
  if (!(kind in REPORTS)) return fail("Unknown report.");
  const v = params.safeParse(p);
  if (!v.success) return fail("Choose the dates again.");
  try {
    const { supabase } = await requireCapability(companyId, kind === "payroll" ? "payroll.manage" : "reports.view");
    const table = await loadReport(supabase, companyId, kind, v.data);
    await audit({
      companyId,
      action: `report.exported`,
      entity: "report",
      entityId: kind,
      details: { from: v.data.from, to: v.data.to, year: v.data.year, month: v.data.month, rows: table.rows.length },
    });
    const range =
      kind === "leave" ? String(v.data.year) : kind === "payroll" ? v.data.month : `${v.data.from}_${v.data.to}`;
    return ok({
      csv: toCsv([table.columns, ...table.rows]),
      fileName: `${kind}-${kind === "estimates" ? "current" : range}.csv`,
    });
  } catch (error) {
    return fail(friendlyError(error));
  }
}

/**
 * Everything the app holds about one person, as JSON, for a privacy request (access or portability).
 * Admins only; PAN and bank account are decrypted here and nowhere else; the export is audited.
 */
export async function exportPersonData(
  companyId: string,
  employeeId: string,
): Promise<ActionResult<{ json: string; fileName: string }>> {
  if (!z.uuid().safeParse(employeeId).success) return fail("Not found.");
  try {
    const { supabase } = await requireCapability(companyId, "people.private");
    const { data, error } = await supabase.rpc("export_employee_data", { p_employee: employeeId });
    if (error) return fail(friendlyError(error));
    const doc = data as { private?: Record<string, unknown> | null; employee?: { code?: string } };
    if (doc.private) {
      for (const k of ["pan", "bank_account"] as const) {
        const v = doc.private[k];
        if (typeof v === "string" && v.startsWith("v1:")) doc.private[k] = decryptPii(v);
      }
    }
    await audit({ companyId, action: "people.data_exported", entity: "employees", entityId: employeeId });
    return ok({
      json: JSON.stringify(doc, null, 2),
      fileName: `personal-data-${doc.employee?.code ?? employeeId}.json`,
    });
  } catch (error) {
    return fail(friendlyError(error));
  }
}
