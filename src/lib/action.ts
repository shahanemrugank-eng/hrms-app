/** Every server action returns one of these. Never throw raw database errors at users. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; /** machine-readable reason, e.g. "has_reports" */ code?: string };

export function ok<T = undefined>(data?: T, message?: string): ActionResult<T> {
  return { ok: true, data: data as T, message };
}

export function fail(error: string, code?: string): ActionResult<never> {
  return { ok: false, error, code };
}

/** The `hint` our SQL guards attach (e.g. "has_reports", "last_admin", "reporting_loop"). */
export function errorHint(error: unknown): string | undefined {
  const hint = (error as { hint?: unknown } | null)?.hint;
  return typeof hint === "string" ? hint : undefined;
}

export class ForbiddenError extends Error {
  constructor(message = "You don't have permission to do that.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

interface DbErrorLike {
  code?: string;
  message?: string;
  hint?: string;
}

/**
 * Turn a database or auth error into a message safe to show.
 * Messages raised deliberately by our SQL (P0001, check violations from guards) are shown as written;
 * anything else becomes a generic message and is logged on the server.
 */
export function friendlyError(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (error instanceof ForbiddenError) return error.message;
  const e = (error ?? {}) as DbErrorLike;
  if (e.code === "42501") return "You don't have permission to do that.";
  if (e.code === "23505") return "That already exists.";
  if ((e.code === "P0001" || e.code === "23514") && e.message && !e.message.includes("violates check constraint")) {
    return e.message;
  }
  // Log what identifies the failure, never the error object: Postgres "details" can carry row values (names, PAN).
  console.error(
    "[action error]",
    e.code ?? (error instanceof Error ? error.name : typeof error),
    e.message?.slice(0, 200) ?? "",
  );
  return fallback;
}
