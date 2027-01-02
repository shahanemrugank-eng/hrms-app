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
  | "clock"
  | "plane"
  | "check"
  | "list"
  | "scale"
  | "kanban"
  | "timer"
  | "tag"
  | "fingerprint"
  | "settings"
  | "wallet"
  | "receipt"
  | "landmark"
  | "chart"
  | "clipboard"
  | "userPlus"
  | "laptop"
  | "briefcase"
  | "logOut";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  /** Shown only to users who can view this capability. */
  capability?: Capability;
  /** Shown only when the company uses this optional module. */
  feature?: "attendance" | "onboarding";
}

/** Company menu. Each module adds its entries when it ships. */
export const companyNav: NavItem[] = [
  { href: "/", label: "Home", icon: "home", capability: "company.read" },
  // Shown while the person has onboarding open (and the only item before their join date).
  { href: "/welcome", label: "My onboarding", icon: "clipboard", capability: "onboarding.self", feature: "onboarding" },
  { href: "/time", label: "Time", icon: "timer", capability: "time.log" },
  {
    href: "/attendance",
    label: "Attendance",
    icon: "fingerprint",
    capability: "attendance.view",
    feature: "attendance",
  },
  { href: "/leave", label: "Leave", icon: "plane", capability: "leave.apply" },
  { href: "/approvals", label: "Approvals", icon: "check", capability: "approvals.view" },
  { href: "/payroll", label: "Payroll", icon: "wallet", capability: "payroll.manage" },
  { href: "/payslips", label: "My payslips", icon: "receipt", capability: "payslips.view" },
  { href: "/my-assets", label: "My assets", icon: "laptop", capability: "assets.self" },
  { href: "/expenses", label: "Travel and expenses", icon: "briefcase", capability: "expenses.self" },
  { href: "/exit", label: "Resignation", icon: "logOut", capability: "exit.self" },
  { href: "/work", label: "Work", icon: "kanban", capability: "work.view" },
  { href: "/people", label: "People", icon: "contact", capability: "people.read" },
  { href: "/onboarding", label: "Onboarding", icon: "userPlus", capability: "onboarding.manage" },
  { href: "/assets", label: "Assets", icon: "laptop", capability: "assets.manage" },
  { href: "/expense-claims", label: "Expense claims", icon: "receipt", capability: "expenses.manage" },
  { href: "/exits", label: "Exits", icon: "logOut", capability: "exit.manage" },
  { href: "/reports", label: "Reports", icon: "chart", capability: "reports.view" },
  { href: "/announcements", label: "Announcements", icon: "megaphone", capability: "announcements.read" },
  { href: "/holidays", label: "Holidays", icon: "calendar", capability: "calendar.read" },
];

/** Shown under "Settings" for those who can see at least one. */
export const settingsNav: NavItem[] = [
  { href: "/settings/users", label: "Users and roles", icon: "users", capability: "people.manage" },
  { href: "/settings/departments", label: "Departments", icon: "layers", capability: "people.manage" },
  { href: "/settings/work-weeks", label: "Work weeks", icon: "clock", capability: "calendar.manage" },
  { href: "/settings/leave-types", label: "Leave types", icon: "list", capability: "leave.manage" },
  { href: "/settings/time-categories", label: "Time categories", icon: "tag", capability: "time.categories" },
  { href: "/settings/attendance", label: "Attendance settings", icon: "settings", capability: "attendance.manage" },
  { href: "/settings/payroll", label: "Payroll settings", icon: "landmark", capability: "payroll.manage" },
  { href: "/settings/onboarding", label: "Onboarding settings", icon: "userPlus", capability: "onboarding.manage" },
  { href: "/settings/expenses", label: "Expense policy", icon: "briefcase", capability: "expenses.manage" },
  { href: "/settings/exit", label: "Exit settings", icon: "logOut", capability: "exit.manage" },
  { href: "/settings/assets", label: "Asset settings", icon: "laptop", capability: "assets.manage" },
  { href: "/settings/leave-balances", label: "Leave balances", icon: "scale", capability: "leave.manage" },
  { href: "/settings/company", label: "Company settings", icon: "building", capability: "company.settings" },
  { href: "/settings/audit", label: "Audit log", icon: "scroll", capability: "audit.read" },
];

export const platformNav: NavItem[] = [
  { href: "/platform", label: "Companies", icon: "building" },
  { href: "/platform/statutory", label: "Statutory rules", icon: "landmark" },
  { href: "/platform/audit", label: "Platform audit", icon: "scroll" },
];

export function isActive(pathname: string, href: string): boolean {
  if (href === "/" || href === "/platform") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
