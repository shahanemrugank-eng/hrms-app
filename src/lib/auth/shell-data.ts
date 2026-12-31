import "server-only";

import { companyNav, platformNav, settingsNav } from "@/components/shell/nav";
import type { NavSection } from "@/components/shell/sidebar-nav";
import type { TopBarProps } from "@/components/shell/top-bar";
import { createClient } from "@/lib/supabase/server";

import { canView, type ActiveCompany, type Session } from "./session";

/** Everything the shell needs, computed on the server so the menu only shows what the user may open. */
export async function shellProps(session: Session, company: ActiveCompany | null, mode: "company" | "platform") {
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);

  const sections: NavSection[] = [];
  if (mode === "company" && company) {
    const { data: att } = await supabase
      .from("attendance_settings")
      .select("attendance_mode")
      .eq("company_id", company.id)
      .maybeSingle();
    const features = new Set(att?.attendance_mode === "punches" ? ["attendance"] : []);
    // "My onboarding" while my own onboarding is open (always before joining).
    if (!company.supportMode) {
      const { data: me } = await supabase.rpc("my_onboarding_employee_id", { p_company_id: company.id });
      if (company.preJoining) features.add("onboarding");
      else if (me) {
        const { count: open } = await supabase
          .from("onboarding_cases")
          .select("id", { count: "exact", head: true })
          .eq("employee_id", me)
          .eq("status", "open");
        if (open) features.add("onboarding");
      }
    }
    sections.push({
      items: companyNav.filter(
        (i) => (!i.capability || canView(company, i.capability)) && (!i.feature || features.has(i.feature)),
      ),
    });
    const settings = settingsNav.filter((i) => !i.capability || canView(company, i.capability));
    if (settings.length) sections.push({ title: "Settings", items: settings });
  }
  if (session.isPlatformAdmin) sections.push({ title: "Platform", items: platformNav });

  // The top-bar timer: the running timer, and what can be timed (my open tasks, then categories).
  let timer: TopBarProps["timer"] = null;
  if (mode === "company" && company && !company.supportMode && canView(company, "time.log")) {
    const { data: me } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
    if (me) {
      const [running, tasks, cats] = await Promise.all([
        supabase
          .from("timers")
          .select("started_at, tasks(title), time_categories(name)")
          .eq("employee_id", me)
          .maybeSingle(),
        supabase
          .from("tasks")
          .select("id, title, projects!inner(code, status)")
          .eq("assignee_id", me)
          .neq("status", "done")
          .is("archived_at", null)
          .neq("projects.status", "closed")
          .order("due_date", { ascending: true, nullsFirst: false })
          .limit(15),
        supabase
          .from("time_categories")
          .select("id, name")
          .eq("company_id", company.id)
          .eq("active", true)
          .order("name"),
      ]);
      timer = {
        companyId: company.id,
        running: running.data
          ? {
              label: running.data.tasks?.title ?? running.data.time_categories?.name ?? "Timer",
              startedAt: running.data.started_at,
            }
          : null,
        options: [
          ...(tasks.data ?? []).map((t) => ({ key: `task:${t.id}`, label: `${t.projects.code} · ${t.title}` })),
          ...(cats.data ?? []).map((c) => ({ key: `cat:${c.id}`, label: c.name })),
        ],
      };
    }
  }

  const props: Omit<TopBarProps, "sections"> & { sections: NavSection[] } = {
    sections,
    companies: session.companies.map((c) => ({ id: c.companyId, name: c.name, suspended: c.status !== "active" })),
    activeCompanyId: company?.id,
    title:
      mode === "platform" ? "Platform console" : company?.supportMode ? `${company.name} (support view)` : undefined,
    user: { name: session.fullName, email: session.email, isPlatformAdmin: session.isPlatformAdmin },
    unread: count ?? 0,
    timer,
  };
  return props;
}
