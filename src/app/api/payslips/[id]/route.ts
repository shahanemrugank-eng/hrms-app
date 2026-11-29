import { type NextRequest } from "next/server";
import { z } from "zod";

import { monthName } from "@/features/payroll/format";
import { renderPayslip } from "@/features/payroll/payslip-pdf";
import { getSession } from "@/lib/auth/session";
import { formatDate } from "@/lib/dates";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * A payslip as PDF. Row-level security decides who may read it: the employee once the run is paid, or an
 * admin of the company. Only after that does the service role fill in the company and employee details.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response("Not found", { status: 404 });
  const session = await getSession();
  if (!session) return new Response("Sign in", { status: 401 });
  if (session.mfaRequired && !session.aal2) return new Response("Two-step sign-in is required", { status: 403 });

  const supabase = await createClient();
  const { data: item } = await supabase
    .from("payroll_items")
    .select(
      "id, company_id, employee_id, paid_days, lop_days, basis_days, gross, deductions, net, payroll_runs(month, paid_on), payroll_lines(code, label, side, amount, sort)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!item) return new Response("Not found", { status: 404 });

  const admin = createAdminClient();
  const [{ data: company }, { data: emp }, { data: priv }] = await Promise.all([
    admin.from("companies").select("name").eq("id", item.company_id).single(),
    admin
      .from("employees")
      .select("code, designation, memberships(profiles(full_name, email))")
      .eq("id", item.employee_id)
      .single(),
    admin
      .from("employee_private")
      .select("pan_last4, uan, bank_account_last4")
      .eq("employee_id", item.employee_id)
      .maybeSingle(),
  ]);
  const profile = emp?.memberships?.profiles;
  const pdf = await renderPayslip({
    company: company?.name ?? "",
    month: monthName(item.payroll_runs?.month ?? ""),
    employee: {
      name: profile?.full_name || profile?.email || "",
      code: emp?.code ?? "",
      designation: emp?.designation ?? null,
      pan_last4: priv?.pan_last4 ?? null,
      uan: priv?.uan ?? null,
      bank_last4: priv?.bank_account_last4 ?? null,
    },
    paidDays: String(item.paid_days),
    lopDays: String(item.lop_days),
    basisDays: String(item.basis_days),
    lines: [...item.payroll_lines].sort((a, b) => a.sort - b.sort).map((l) => ({ ...l, amount: String(l.amount) })),
    gross: String(item.gross),
    deductions: String(item.deductions),
    net: String(item.net),
    paidOn: item.payroll_runs?.paid_on ? formatDate(item.payroll_runs.paid_on) : null,
  });
  const month = (item.payroll_runs?.month ?? "").slice(0, 7);
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="payslip-${month}-${emp?.code ?? "employee"}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
