import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { serverEnv } from "@/lib/env/server";

import { decryptWithKey, encryptWithKey } from "./pii-core";

/**
 * Field encryption for PAN and bank account numbers (AES-256-GCM).
 * The key lives only in the server environment (PII_ENCRYPTION_KEY); the database stores ciphertext
 * plus the last four characters for display.
 */
function key(): Buffer {
  return Buffer.from(serverEnv.PII_ENCRYPTION_KEY, "base64");
}

export function encryptPii(plain: string): string {
  return encryptWithKey(plain, key(), { createCipheriv, randomBytes });
}

export function decryptPii(ciphertext: string): string {
  return decryptWithKey(ciphertext, key(), { createDecipheriv });
}

export { last4 } from "./pii-core";
