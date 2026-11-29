import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export const REPORTS = {
  time: "Time by project and person",
  estimates: "Estimate against actual",
  attendance: "Attendance and absences",
  leave: "Leave balances",
  payroll: "Payroll register",
} as const;
export type ReportKind = keyof typeof REPORTS;

export interface ReportTable {
  columns: string[];
  rows: (string | number)[][];
  /** Indexes of numeric columns (right-aligned, totalled). */
  numeric: number[];
}

const hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

async function names(supabase: Client, companyId: string) {
  const { data } = await supabase.rpc("company_directory", { p_company_id: companyId });
  return new Map((data ?? []).map((p) => [p.employee_id, { name: p.full_name || p.email, code: p.code }]));
}

/**
 * Each report runs as the signed-in user: the database functions return only what that person's screens show
 * (their own data, their team's, or everyone's for an admin). The payroll register is for admins only (RLS).
 */
export async function loadReport(
  supabase: Client,
  companyId: string,
  kind: ReportKind,
  p: { from: string; to: string; year: number; month: string },
): Promise<ReportTable> {
  const who = await names(supabase, companyId);
  const person = (id: string | null) => (id ? (who.get(id)?.name ?? "—") : "—");
  const code = (id: string | null) => (id ? (who.get(id)?.code ?? "") : "");

  if (kind === "time") {
    const { data, error } = await supabase.rpc("report_time", { p_company: companyId, p_from: p.from, p_to: p.to });
    if (error) throw error;
    const rows = (data ?? [])
      .map((r) => [
        code(r.employee_id),
        person(r.employee_id),
        r.project_code ? `${r.project_code} · ${r.project_name}` : `(${r.category ?? "Other"})`,
        hours(Number(r.minutes)),
      ])
      .sort((a, b) => String(a[2]).localeCompare(String(b[2])) || String(a[1]).localeCompare(String(b[1])));
    return { columns: ["Code", "Person", "Project or category", "Hours"], rows, numeric: [3] };
  }
  if (kind === "estimates") {
    const { data, error } = await supabase.rpc("report_estimates", { p_company: companyId });
    if (error) throw error;
    const rows = (data ?? []).map((r) => {
      const est = r.estimate_minutes ?? 0;
      const logged = Number(r.logged_minutes);
      return [
        r.project_code,
        r.task_title,
        r.status.replace("_", " "),
        person(r.assignee_id),
        hours(est),
        hours(logged),
        est ? `${Math.round((logged / est) * 100)}%` : "—",
      ];
    });
    return {
      columns: ["Project", "Task", "Status", "Assignee", "Estimate (h)", "Logged (h)", "Used"],
      rows,
      numeric: [4, 5],
    };
  }
  if (kind === "attendance") {
    const { data, error } = await supabase.rpc("report_attendance", {
      p_company: companyId,
      p_from: p.from,
      p_to: p.to,
    });
    if (error) throw error;
    const rows = (data ?? [])
      .map((r) => [
        code(r.employee_id),
        person(r.employee_id),
        r.present,
        r.half_day,
        r.short,
        r.missing_punch,
        r.no_punch,
        r.leave,
        hours(Number(r.worked_minutes)),
        Number(r.absence_days),
        r.unreviewed,
      ])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    return {
      columns: [
        "Code",
        "Person",
        "Present",
        "Half day",
        "Short",
        "Missing punch",
        "No punch",
        "Leave",
        "Hours at work",
        "Absence days",
        "To review",
      ],
      rows,
      numeric: [2, 3, 4, 5, 6, 7, 8, 9, 10],
    };
  }
  if (kind === "leave") {
    const { data, error } = await supabase.rpc("report_leave_balances", { p_company: companyId, p_year: p.year });
    if (error) throw error;
    const rows = (data ?? []).map((r) => [
      code(r.employee_id),
      person(r.employee_id),
      r.code,
      r.name,
      Number(r.balance),
      Number(r.pending),
      Number(r.available),
    ]);
    return {
      columns: ["Code", "Person", "Type", "Leave type", "Balance", "Pending", "Available"],
      rows,
      numeric: [4, 5, 6],
    };
  }
  // Payroll register: approved (or later) regular payroll of the month. Admins only (row-level security).
  const { data: run } = await supabase
    .from("payroll_runs")
    .select("id")
    .eq("company_id", companyId)
    .eq("kind", "regular")
    .eq("month", `${p.month}-01`)
    .in("status", ["approved", "paid", "locked"])
    .maybeSingle();
  if (!run)
    return {
      columns: ["Code", "Person", "Gross", "Deductions", "Net", "Employer cost"],
      rows: [],
      numeric: [2, 3, 4, 5],
    };
  const { data: items, error } = await supabase
    .from("payroll_items")
    .select("employee_id, paid_days, gross, deductions, net, employer_cost")
    .eq("run_id", run.id);
  if (error) throw error;
  const rows = (items ?? [])
    .map((i) => [
      code(i.employee_id),
      person(i.employee_id),
      Number(i.paid_days),
      String(i.gross),
      String(i.deductions),
      String(i.net),
      String(i.employer_cost),
    ])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return {
    columns: ["Code", "Person", "Paid days", "Gross", "Deductions", "Net", "Employer cost"],
    rows,
    numeric: [2, 3, 4, 5, 6],
  };
}
