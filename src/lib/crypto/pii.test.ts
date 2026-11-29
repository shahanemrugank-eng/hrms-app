import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { decryptWithKey, encryptWithKey, last4 } from "./pii-core";

const key = randomBytes(32);
const enc = (s: string, k = key) => encryptWithKey(s, k, { createCipheriv, randomBytes });
const dec = (s: string, k = key) => decryptWithKey(s, k, { createDecipheriv });

describe("PII encryption (AES-256-GCM)", () => {
  it("round-trips", () => {
    expect(dec(enc("ABCDE1234F"))).toBe("ABCDE1234F");
    expect(dec(enc("123456789012"))).toBe("123456789012");
  });

  it("produces different ciphertext each time (random IV) and never contains the plain text", () => {
    const a = enc("ABCDE1234F");
    const b = enc("ABCDE1234F");
    expect(a).not.toBe(b);
    expect(a.startsWith("v1:")).toBe(true);
    expect(a).not.toContain("ABCDE1234F");
  });

  it("rejects a wrong key", () => {
    expect(() => dec(enc("ABCDE1234F"), randomBytes(32))).toThrow();
  });

  it("rejects tampered ciphertext", () => {
    const c = enc("ABCDE1234F");
    const raw = Buffer.from(c.slice(3), "base64url");
    raw[raw.length - 1] = raw[raw.length - 1]! ^ 1;
    expect(() => dec(`v1:${raw.toString("base64url")}`)).toThrow();
  });

  it("rejects keys of the wrong size and unknown formats", () => {
    expect(() => enc("x", randomBytes(16))).toThrow(/32 bytes/);
    expect(() => dec("v2:abc")).toThrow(/format/);
  });

  it("keeps the last four characters for display", () => {
    expect(last4("ABCDE1234F")).toBe("234F");
  });
});
