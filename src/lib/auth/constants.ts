export const ACTIVE_COMPANY_COOKIE = "hrms_company";

/** Paths reachable without signing in. */
export const PUBLIC_PATHS = [
  "/sign-in",
  "/forgot-password",
  "/reset-password",
  "/auth",
  "/invite",
  "/api/health",
  "/api/attendance/v1",
  "/api/jobs",
];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
