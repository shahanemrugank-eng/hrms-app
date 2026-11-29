import type { Capability } from "@/lib/capabilities";

export type NavIcon =
  | "home"
  | "users"
  | "building"
  | "scroll"
  | "bell"
  | "shield"
  | "contact"
  | "megaphone"
  | "calendar"
  | "layers"
  | "clock";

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
  { href: "/people", label: "People", icon: "contact", capability: "people.read" },
  { href: "/announcements", label: "Announcements", icon: "megaphone", capability: "announcements.read" },
  { href: "/holidays", label: "Holidays", icon: "calendar", capability: "calendar.read" },
];

/** Shown under "Settings" for those who can see at least one. */
export const settingsNav: NavItem[] = [
  { href: "/settings/users", label: "Users and roles", icon: "users", capability: "people.manage" },
  { href: "/settings/departments", label: "Departments", icon: "layers", capability: "people.manage" },
  { href: "/settings/work-weeks", label: "Work weeks", icon: "clock", capability: "calendar.manage" },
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
