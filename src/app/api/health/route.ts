import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Liveness check for uptime monitors and deploy smoke tests. */
export function GET() {
  return NextResponse.json({ status: "ok", commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "local" });
}
