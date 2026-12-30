import "server-only";

import { ForbiddenError } from "@/lib/action";
import { can, PRE_JOINING_ALLOWED, type Capability } from "@/lib/capabilities";
import { createClient } from "@/lib/supabase/server";

import { getSession, type Session } from "./session";

/**
 * For server actions that change company data. Checks, in order: signed in, two-step sign-in where
 * required, an active membership in an active company, and the capability. Support mode never passes.
 * Returns a Supabase client acting as the user, so row-level security still applies to the write.
 */
export async function requireCapability(companyId: string, capability: Capability) {
  const session = await getSession();
  if (!session) throw new ForbiddenError("Please sign in again.");
  if (session.mfaRequired && !session.aal2) throw new ForbiddenError("Two-step sign-in is required.");

  const membership = session.companies.find((c) => c.companyId === companyId);
  if (!membership) throw new ForbiddenError();
  if (membership.status !== "active") throw new ForbiddenError("This company is suspended.");
  if (membership.preJoining && !PRE_JOINING_ALLOWED.includes(capability)) {
    throw new ForbiddenError("This opens on your joining date.");
  }
  if (!can(membership.role, capability)) throw new ForbiddenError();

  return { session, membership, supabase: await createClient() };
}

/** For platform console actions. */
export async function requirePlatformAdmin(): Promise<{
  session: Session;
  supabase: Awaited<ReturnType<typeof createClient>>;
}> {
  const session = await getSession();
  if (!session?.isPlatformAdmin) throw new ForbiddenError();
  if (!session.aal2) throw new ForbiddenError("Two-step sign-in is required.");
  return { session, supabase: await createClient() };
}
