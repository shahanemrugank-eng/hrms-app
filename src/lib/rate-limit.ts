import "server-only";

import { headers } from "next/headers";

import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Fixed-window rate limits, counted in the database (private.rate_limits) so they hold across server instances.
 * Keys never contain secrets; emails are lower-cased. A failure to count is allowed through (and logged), so an
 * outage of this check cannot lock everyone out.
 */
export const LIMITS = {
  signInEmail: { max: 5, windowSeconds: 15 * 60 },
  signInIp: { max: 30, windowSeconds: 15 * 60 },
  passwordResetEmail: { max: 3, windowSeconds: 60 * 60 },
  inviteCompany: { max: 50, windowSeconds: 60 * 60 },
  invitationIp: { max: 20, windowSeconds: 15 * 60 },
} as const;

export const RATE_LIMITED = "Too many attempts. Please wait a few minutes and try again.";

export async function clientIp(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : "unknown";
}

/** True when the key is already over its limit (does not count this attempt). */
export async function limited(key: string, limit: { max: number; windowSeconds: number }): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("rate_limit_exceeded", {
    p_key: key.slice(0, 200),
    p_max: limit.max,
    p_window_seconds: limit.windowSeconds,
  });
  if (error) {
    console.error("[rate limit] could not check", error.code);
    return false;
  }
  return data === true;
}

/** Count one attempt; true when it is still within the limit. */
export async function allow(key: string, limit: { max: number; windowSeconds: number }): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("consume_rate_limit", {
    p_key: key.slice(0, 200),
    p_max: limit.max,
    p_window_seconds: limit.windowSeconds,
  });
  if (error) {
    console.error("[rate limit] could not count", error.code);
    return true;
  }
  return data === true;
}

export async function resetLimit(key: string): Promise<void> {
  await createAdminClient().rpc("reset_rate_limit", { p_key: key.slice(0, 200) });
}
