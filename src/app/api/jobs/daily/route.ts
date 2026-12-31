import { timingSafeEqual } from "node:crypto";

import { type NextRequest } from "next/server";

import { sendDueInvitations } from "@/features/onboarding/invite-job";
import { serverEnv } from "@/lib/env/server";

export const dynamic = "force-dynamic";

/**
 * Daily jobs that need the app (sending email), called by Vercel Cron with `Authorization: Bearer $CRON_SECRET`.
 * Database-only jobs run in pg_cron instead. Without CRON_SECRET set, the route refuses every call.
 */
export async function GET(req: NextRequest) {
  const secret = serverEnv.CRON_SECRET;
  if (!secret) return new Response("Not configured", { status: 503 });
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const invitations = await sendDueInvitations();
  return Response.json({ invitations });
}
