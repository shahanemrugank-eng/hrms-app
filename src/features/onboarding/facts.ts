import "server-only";

import type { IsoDate } from "@/lib/dates";
import type { createClient } from "@/lib/supabase/server";

import type { LetterFacts, LetterKind } from "./letters";

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Everything a letter needs, read as the signed-in admin (row-level security applies). The salary shown is the
 * structure in force on the join date, or the latest one if the person has already joined and it changed since.
 */
export async function gatherLetterFacts(
  supabase: Client,
  companyId: string,
  employeeId: string,
  kind: LetterKind,
  today: IsoDate,
): Promise<
  | { ok: true; facts: LetterFacts; template: { title: string; body: string }; count: number }
  | { ok: false; error: string }
> {
  const { data: emp } = await supabase
    .from("employees")
    .select(
      "id, code, designation, grade, skill_category, employment_type, join_date, work_state, probation_end, contract_end, notice_days, work_week_id, departments(name), memberships!inner(profiles!inner(full_name, email))",
    )
    .eq("id", employeeId)
    .eq("company_id", companyId)
    .maybeSingle();
  if (!emp) return { ok: false, error: "Employee not found." };

  const asOf = kind === "appointment" ? emp.join_date : emp.join_date > today ? emp.join_date : today;
  const [settings, priv, template, issued, structure, weeks, leave, separation] = await Promise.all([
    supabase.from("onboarding_settings").select("*").eq("company_id", companyId).maybeSingle(),
    supabase.from("employee_private").select("address_current").eq("employee_id", employeeId).maybeSingle(),
    supabase
      .from("letter_templates")
      .select("title, body")
      .eq("company_id", companyId)
      .eq("kind", kind)
      .eq("active", true)
      .maybeSingle(),
    supabase
      .from("issued_letters")
      .select("id", { count: "exact", head: true })
      .eq("employee_id", employeeId)
      .eq("kind", kind),
    supabase
      .from("salary_structures")
      .select(
        "effective_from, pf_applicable, esi_applicable, structure_lines(monthly_amount, salary_components(name, type, sort))",
      )
      .eq("employee_id", employeeId)
      .lte("effective_from", asOf)
      .order("effective_from", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("work_weeks").select("id, hours_per_day, weekly_offs, is_default").eq("company_id", companyId),
    supabase
      .from("leave_types")
      .select("name, annual_quota, paid")
      .eq("company_id", companyId)
      .eq("active", true)
      .order("name"),
    supabase
      .from("separations")
      .select("approved_last_day")
      .eq("employee_id", employeeId)
      .in("status", ["accepted", "closed"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!template.data) return { ok: false, error: `There is no active ${kind} letter template.` };

  const week =
    (weeks.data ?? []).find((w) => w.id === emp.work_week_id) ?? (weeks.data ?? []).find((w) => w.is_default) ?? null;
  const s = settings.data;
  const lines = (structure.data?.structure_lines ?? [])
    .filter((l) => l.salary_components?.type === "earning" && Number(l.monthly_amount) > 0)
    .sort((a, b) => (a.salary_components?.sort ?? 0) - (b.salary_components?.sort ?? 0))
    .map((l) => ({ label: l.salary_components?.name ?? "", amount: String(l.monthly_amount) }));

  const facts: LetterFacts = {
    company: {
      legal_name: s?.legal_name ?? null,
      registered_address: s?.registered_address ?? null,
      registration_no: s?.registration_no ?? null,
      signatory_name: s?.signatory_name ?? null,
      signatory_designation: s?.signatory_designation ?? null,
    },
    employee: {
      name: emp.memberships.profiles.full_name || emp.memberships.profiles.email,
      code: emp.code,
      address: priv.data?.address_current ?? null,
      designation: emp.designation,
      department: emp.departments?.name ?? null,
      grade: emp.grade,
      skill_category: emp.skill_category,
      employment_type: emp.employment_type,
      join_date: emp.join_date as IsoDate,
      work_state: emp.work_state,
      probation_end: (emp.probation_end as IsoDate | null) ?? null,
      contract_end: (emp.contract_end as IsoDate | null) ?? null,
      notice_days: emp.notice_days,
    },
    wages: structure.data ? { lines, pf: structure.data.pf_applicable, esi: structure.data.esi_applicable } : null,
    work: {
      hours_per_day: Number(week?.hours_per_day ?? 8),
      weekly_offs: (week?.weekly_offs as Record<string, "all" | number[]>) ?? { "0": "all" },
    },
    leave: (leave.data ?? [])
      .filter((l) => l.paid)
      .map((l) => ({ name: l.name, annual_quota: Number(l.annual_quota) })),
    exit: separation.data?.approved_last_day ? { last_day: separation.data.approved_last_day as IsoDate } : null,
    letter: { reference: "", date: today },
  };
  return { ok: true, facts, template: template.data, count: issued.count ?? 0 };
}
