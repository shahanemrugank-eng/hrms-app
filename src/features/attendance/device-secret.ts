import "server-only";

import { createHash, randomBytes } from "node:crypto";

/** A device secret is shown once; only its SHA-256 is stored. */
export function newDeviceSecret(): { secret: string; hash: string } {
  const secret = `hrd_${randomBytes(32).toString("base64url")}`;
  return { secret, hash: hashDeviceSecret(secret) };
}

export function hashDeviceSecret(secret: string): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}
