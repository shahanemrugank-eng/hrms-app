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
    sections.push({ items: companyNav.filter((i) => !i.capability || canView(company, i.capability)) });
    const settings = settingsNav.filter((i) => !i.capability || canView(company, i.capability));
    if (settings.length) sections.push({ title: "Settings", items: settings });
  }
  if (session.isPlatformAdmin) sections.push({ title: "Platform", items: platformNav });

  const props: Omit<TopBarProps, "sections"> & { sections: NavSection[] } = {
    sections,
    companies: session.companies.map((c) => ({ id: c.companyId, name: c.name, suspended: c.status !== "active" })),
    activeCompanyId: company?.id,
    title:
      mode === "platform" ? "Platform console" : company?.supportMode ? `${company.name} (support view)` : undefined,
    user: { name: session.fullName, email: session.email, isPlatformAdmin: session.isPlatformAdmin },
    unread: count ?? 0,
  };
  return props;
}
