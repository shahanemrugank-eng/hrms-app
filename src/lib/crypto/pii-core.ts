import type {
  createCipheriv as CreateCipheriv,
  createDecipheriv as CreateDecipheriv,
  randomBytes as RandomBytes,
} from "node:crypto";

/**
 * Format: "v1:" + base64url(iv[12] | tag[16] | ciphertext). The version prefix allows key rotation later.
 * Split from pii.ts so it can be unit-tested without the server environment.
 */
const VERSION = "v1";

export function encryptWithKey(
  plain: string,
  key: Buffer,
  deps: { createCipheriv: typeof CreateCipheriv; randomBytes: typeof RandomBytes },
): string {
  if (key.length !== 32) throw new Error("PII_ENCRYPTION_KEY must be 32 bytes (base64)");
  const iv = deps.randomBytes(12);
  const cipher = deps.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VERSION}:${Buffer.concat([iv, tag, ciphertext]).toString("base64url")}`;
}

export function decryptWithKey(
  value: string,
  key: Buffer,
  deps: { createDecipheriv: typeof CreateDecipheriv },
): string {
  if (key.length !== 32) throw new Error("PII_ENCRYPTION_KEY must be 32 bytes (base64)");
  const [version, payload] = value.split(":", 2);
  if (version !== VERSION || !payload) throw new Error("Unknown ciphertext format");
  const raw = Buffer.from(payload, "base64url");
  if (raw.length < 29) throw new Error("Ciphertext is too short");
  const decipher = deps.createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

/** The last four characters, for "•••• 1234" display. */
export function last4(value: string): string {
  return value.slice(-4);
}
