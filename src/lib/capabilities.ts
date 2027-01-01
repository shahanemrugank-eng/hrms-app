/**
 * One map from role to capability. Modules add their own entries here.
 * The database enforces access with row-level security; this map decides what the UI offers
 * and what server actions accept, and must never be looser than the policies.
 */
export type Role = "admin" | "manager" | "member";

export const CAPABILITIES = {
  "company.read": ["admin", "manager", "member"],
  "people.read": ["admin", "manager", "member"],
  "people.private": ["admin"],
  "calendar.read": ["admin", "manager", "member"],
  "calendar.manage": ["admin"],
  "announcements.read": ["admin", "manager", "member"],
  "announcements.manage": ["admin"],
  "leave.apply": ["admin", "manager", "member"],
  "leave.manage": ["admin"],
  // Anyone can be an approver (manager, admin, or the company's fallback approver); the database decides.
  "approvals.view": ["admin", "manager", "member"],
  // Projects: the database decides who sees which project; these only shape the UI.
  "work.view": ["admin", "manager", "member"],
  "projects.create": ["admin", "manager"],
  "time.log": ["admin", "manager", "member"],
  "time.team": ["admin", "manager"],
  "time.absences": ["admin"],
  "time.categories": ["admin"],
  // Attendance (05b): shown only when the company's attendance mode is "punches".
  "attendance.view": ["admin", "manager", "member"],
  "attendance.team": ["admin", "manager"],
  "attendance.manage": ["admin"],
  // Payroll (06): salaries are for admins only; everyone sees their own payslips once paid.
  "payroll.manage": ["admin"],
  "payslips.view": ["admin", "manager", "member"],
  // Reports (07): everyone may open them; each report shows only what its screens would.
  "reports.view": ["admin", "manager", "member"],
  // Onboarding (08): everyone fills in their own checklist (also before joining); admins run it.
  "onboarding.self": ["admin", "manager", "member"],
  "onboarding.manage": ["admin"],
  // Assets (09): everyone sees what they hold and can ask for more; managers also see their team's; admins run the register.
  "assets.self": ["admin", "manager", "member"],
  "assets.manage": ["admin"],
  // Travel and expense (10): everyone claims; approvers decide in Approvals; admins check, reimburse and set policy.
  "expenses.self": ["admin", "manager", "member"],
  "expenses.manage": ["admin"],
  // Exit (11): everyone can resign and follow their own exit; managers accept in Approvals; admins run exits.
  "exit.self": ["admin", "manager", "member"],
  "exit.manage": ["admin"],
  "company.settings": ["admin"],
  "people.manage": ["admin"],
  "audit.read": ["admin"],
  "support.grant": ["admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Capability = keyof typeof CAPABILITIES;

/** Pages a platform admin may VIEW (read-only) through a support grant. */
export const SUPPORT_VIEWABLE: readonly Capability[] = [
  "company.read",
  "company.settings",
  "people.manage",
  "people.read",
  "calendar.read",
  "calendar.manage",
  "announcements.read",
  "work.view",
  "time.team",
  "attendance.team",
  "attendance.manage",
  "reports.view",
  "onboarding.manage",
  "assets.manage",
  "expenses.manage",
  "exit.manage",
];

/** What someone who has accepted their invitation but not yet joined may open. The database enforces the same. */
export const PRE_JOINING_ALLOWED: readonly Capability[] = ["onboarding.self"];

export function can(role: Role | null | undefined, capability: Capability): boolean {
  if (!role) return false;
  return (CAPABILITIES[capability] as readonly Role[]).includes(role);
}

export const ROLES: readonly Role[] = ["admin", "manager", "member"];

export const ROLE_LABELS: Record<Role, string> = { admin: "Admin", manager: "Manager", member: "Member" };
