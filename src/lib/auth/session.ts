import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { can, PRE_JOINING_ALLOWED, SUPPORT_VIEWABLE, type Capability, type Role } from "@/lib/capabilities";
import { createClient } from "@/lib/supabase/server";

import { ACTIVE_COMPANY_COOKIE } from "./constants";

export interface CompanyMembership {
  companyId: string;
  name: string;
  slug: string;
  status: "active" | "suspended";
  timezone: string;
  role: Role;
  /** Accepted the invitation but has not reached their join date: sees only their onboarding. */
  preJoining: boolean;
}

export interface Session {
  userId: string;
  email: string;
  fullName: string;
  /** Has passed two-step sign-in in this session. */
  aal2: boolean;
  /** Is in platform_admins (whether or not they have passed two-step sign-in yet). */
  isPlatformAdmin: boolean;
  /** Platform admins and company admins must use two-step sign-in. */
  mfaRequired: boolean;
  companies: CompanyMembership[];
}

export interface ActiveCompany {
  id: string;
  name: string;
  timezone: string;
  /** The user's role; null in support mode. */
  role: Role | null;
  /** A platform admin viewing through a support grant. Nothing can be changed. */
  supportMode: boolean;
  /** Joining later: only the onboarding pages (capability "onboarding.self") are open. */
  preJoining: boolean;
}

/** The signed-in user, or null. Cached for the request. */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [aal, profile, platform, companies] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle(),
    supabase.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle(),
    supabase.rpc("my_companies"),
  ]);

  const memberships: CompanyMembership[] = (companies.data ?? []).map((c) => ({
    companyId: c.company_id,
    name: c.name,
    slug: c.slug,
    status: c.company_status,
    timezone: c.timezone,
    role: c.role,
    preJoining: c.pre_joining,
  }));
  const isPlatformAdmin = !!platform.data;

  return {
    userId: user.id,
    email: profile.data?.email ?? user.email ?? "",
    fullName: profile.data?.full_name ?? "",
    aal2: aal.data?.currentLevel === "aal2",
    isPlatformAdmin,
    mfaRequired: isPlatformAdmin || memberships.some((m) => m.role === "admin"),
    companies: memberships,
  };
});

/** Signed in and, where required, through two-step sign-in. Otherwise redirects. */
export async function requireSession(next = "/"): Promise<Session> {
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  if (session.mfaRequired && !session.aal2) redirect(`/mfa?next=${encodeURIComponent(next)}`);
  return session;
}

/**
 * The company the user is working in: the cookie's company if they are an active member of it,
 * otherwise their first active company. A platform admin with a support grant can view a company
 * they are not a member of (support mode).
 */
export const getActiveCompany = cache(async (): Promise<ActiveCompany | null> => {
  const session = await getSession();
  if (!session) return null;
  const wanted = (await cookies()).get(ACTIVE_COMPANY_COOKIE)?.value;
  const active = session.companies.filter((c) => c.status === "active");

  const member = active.find((c) => c.companyId === wanted) ?? (wanted && session.isPlatformAdmin ? null : active[0]);
  if (member) {
    return {
      id: member.companyId,
      name: member.name,
      timezone: member.timezone,
      role: member.role,
      supportMode: false,
      preJoining: member.preJoining,
    };
  }

  if (wanted && session.isPlatformAdmin && session.aal2) {
    const supabase = await createClient();
    const { data: hasAccess } = await supabase.rpc("has_support_access", { p_company_id: wanted });
    if (hasAccess) {
      const { data: company } = await supabase.from("companies").select("id, name, timezone").eq("id", wanted).single();
      if (company) return { ...company, role: null, supportMode: true, preJoining: false };
    }
  }

  return active[0]
    ? {
        id: active[0].companyId,
        name: active[0].name,
        timezone: active[0].timezone,
        role: active[0].role,
        supportMode: false,
        preJoining: active[0].preJoining,
      }
    : null;
});

/** Can the current user see a page needing this capability (support mode views read-only pages)? */
export function canView(company: ActiveCompany, capability: Capability): boolean {
  if (company.preJoining) return PRE_JOINING_ALLOWED.includes(capability);
  return company.supportMode ? SUPPORT_VIEWABLE.includes(capability) : can(company.role, capability);
}

/** For pages: the active company, if the user may view this capability there. Otherwise 404-style redirect. */
export async function requireCompanyPage(capability: Capability, path: string) {
  const session = await requireSession(path);
  const company = await getActiveCompany();
  if (!company) redirect(session.isPlatformAdmin ? "/platform" : "/no-access");
  if (!canView(company, capability)) redirect(company.preJoining ? "/welcome" : "/");
  return { session, company };
}
