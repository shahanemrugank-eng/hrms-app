import "server-only";

import { createHash, randomBytes } from "node:crypto";

/** A random URL-safe secret for links (256 bits). Only its hash is stored. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Must match the SQL: encode(sha256(convert_to(token, 'UTF8')), 'hex'). */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
