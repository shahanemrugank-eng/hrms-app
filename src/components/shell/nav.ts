import type { Capability } from "@/lib/capabilities";

export type NavIcon = "home" | "users" | "building" | "scroll" | "bell" | "shield";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  /** Shown only to users who can view this capability. */
  capability?: Capability;
}

/** Company menu. Each module adds its entries when it ships. */
export const companyNav: NavItem[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/settings/users", label: "Users and roles", icon: "users", capability: "people.manage" },
  { href: "/settings/company", label: "Company settings", icon: "building", capability: "company.settings" },
  { href: "/settings/audit", label: "Audit log", icon: "scroll", capability: "audit.read" },
];

export const platformNav: NavItem[] = [
  { href: "/platform", label: "Companies", icon: "building" },
  { href: "/platform/audit", label: "Platform audit", icon: "scroll" },
];

export function isActive(pathname: string, href: string): boolean {
  if (href === "/" || href === "/platform") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
