/**
 * Generic punch ingestion API, for relays, vendor software and simulators. Any device works through it.
 *
 *   POST /api/attendance/v1/punches
 *   X-Device-Serial: <registered serial number>
 *   Authorization: Bearer <device secret>
 *   { "punches": [ { "pin": "1003", "time": "2026-11-18T09:00:00+05:30", "direction": "in" } ] }
 *
 * "time" without an offset is read in the device's time zone (or the company's). "direction" is optional.
 * The response is sent only after the punches are saved, so a device should resend until it gets a 200;
 * resends are harmless (the same pin, time and device is stored once). Only pin, time and direction are
 * read: any other field (fingerprint, face, photo) is dropped before it reaches the database.
 */
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { hashDeviceSecret } from "@/features/attendance/device-secret";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 512 * 1024;

const body = z.object({
  punches: z
    .array(
      // Unknown keys are stripped by zod: biometric fields never travel further.
      z.object({
        pin: z.union([z.string(), z.number()]).transform(String),
        time: z.string().max(40),
        direction: z.enum(["in", "out", "unknown"]).optional(),
      }),
    )
    .max(1000),
});

const json = (status: number, payload: Record<string, unknown>) =>
  NextResponse.json(payload, { status, headers: { "Cache-Control": "no-store" } });

function clientIp(req: NextRequest): string | null {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
  return ip && /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : null;
}

export async function POST(req: NextRequest) {
  const serial = req.headers.get("x-device-serial")?.trim() ?? "";
  const auth = req.headers.get("authorization") ?? "";
  const secret = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!/^[A-Za-z0-9._:-]{3,64}$/.test(serial) || !secret) {
    return json(401, { error: "device_rejected" });
  }
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return json(413, { error: "too_large" });

  let parsed: z.infer<typeof body>;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return json(413, { error: "too_large" });
    const result = body.safeParse(JSON.parse(text));
    if (!result.success) return json(400, { error: "bad_request", detail: "Send {punches: [{pin, time, direction}]}" });
    parsed = result.data;
  } catch {
    return json(400, { error: "bad_request" });
  }

  const { data, error } = await createAdminClient().rpc("ingest_device_punches", {
    p_serial: serial,
    p_secret_hash: hashDeviceSecret(secret),
    p_ip: clientIp(req) ?? undefined,
    p_punches: parsed.punches,
  });
  if (error) {
    const hint = (error as { hint?: string }).hint;
    // Logged without the secret, so odd volumes and probing can be spotted.
    console.warn("attendance ingest refused", { serial, hint: hint ?? error.code });
    if (hint === "device_rejected" || hint === "ip_rejected") return json(401, { error: hint });
    if (hint === "rate_limited") return json(429, { error: hint });
    if (hint === "bad_request") return json(400, { error: hint });
    return json(500, { error: "server_error" });
  }
  return json(200, { ok: true, ...(data as Record<string, unknown>) });
}
