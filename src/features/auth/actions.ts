"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { ACTIVE_COMPANY_COOKIE } from "@/lib/auth/constants";
import { serverEnv } from "@/lib/env/server";
import { allow, clientIp, limited, LIMITS, RATE_LIMITED, resetLimit } from "@/lib/rate-limit";
import { safeNext } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";

import { emailSchema, firstIssue, passwordSchema } from "./schemas";

const signInSchema = z.object({ email: emailSchema, password: z.string().min(1, "Enter your password.") });

export async function signIn(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = signInSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return fail(firstIssue(parsed.error));

  // Slow down password guessing: failed attempts per account and per address.
  const emailKey = `signin:email:${parsed.data.email.toLowerCase()}`;
  const ipKey = `signin:ip:${await clientIp()}`;
  if ((await limited(emailKey, LIMITS.signInEmail)) || (await limited(ipKey, LIMITS.signInIp)))
    return fail(RATE_LIMITED);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    await Promise.all([allow(emailKey, LIMITS.signInEmail), allow(ipKey, LIMITS.signInIp)]);
    return fail("Email or password is incorrect.");
  }
  await resetLimit(emailKey);

  // The app layout sends admins on to two-step sign-in.
  redirect(safeNext(form.get("next")?.toString()));
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  (await cookies()).delete(ACTIVE_COMPANY_COOKIE);
  redirect("/sign-in");
}

export async function requestPasswordReset(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = emailSchema.safeParse(form.get("email"));
  if (!parsed.success) return fail(firstIssue(parsed.error));

  if (!(await allow(`reset:email:${parsed.data.toLowerCase()}`, LIMITS.passwordResetEmail))) return fail(RATE_LIMITED);

  const supabase = await createClient();
  const redirectTo = new URL("/auth/callback?next=/reset-password", serverEnv.NEXT_PUBLIC_APP_URL).toString();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo });
  if (error) console.error("[reset password] failed", error.code ?? error.name);

  // Same answer whether or not the account exists.
  return ok(undefined, "If an account exists for that email, we have sent a link to reset the password.");
}

export async function updatePassword(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const password = passwordSchema.safeParse(form.get("password"));
  if (!password.success) return fail(firstIssue(password.error));
  if (form.get("password") !== form.get("confirm")) return fail("The passwords do not match.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("This reset link has expired. Request a new one.");

  const { error } = await supabase.auth.updateUser({ password: password.data });
  if (error) return fail(error.message.includes("AAL2") ? "Complete two-step sign-in first." : friendlyError(error));

  redirect("/");
}
