import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

const { contentMatchesType } = await import("./storage");

const bytes = (...b: number[]) => new Uint8Array(b);
const text = (s: string) => new TextEncoder().encode(s);

describe("upload content checks", () => {
  it("accepts files whose first bytes match their type", () => {
    expect(contentMatchesType(text("%PDF-1.7\n..."), "application/pdf")).toBe(true);
    expect(contentMatchesType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0), "image/png")).toBe(true);
    expect(contentMatchesType(bytes(0xff, 0xd8, 0xff, 0xe0), "image/jpeg")).toBe(true);
    expect(contentMatchesType(text("RIFF\x00\x00\x00\x00WEBPVP8 "), "image/webp")).toBe(true);
    expect(
      contentMatchesType(
        bytes(0x50, 0x4b, 0x03, 0x04, 0x14),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ),
    ).toBe(true);
    expect(contentMatchesType(text("name,amount\nAsha,10\n"), "text/csv")).toBe(true);
  });

  it("refuses a disguised file", () => {
    expect(contentMatchesType(text("<html><script>alert(1)</script>"), "application/pdf")).toBe(false);
    expect(contentMatchesType(text("%PDF-1.7"), "image/png")).toBe(false);
    expect(contentMatchesType(text("<!DOCTYPE html><html>"), "text/plain")).toBe(false);
    expect(contentMatchesType(text("  <svg onload=alert(1)>"), "text/csv")).toBe(false);
    expect(contentMatchesType(bytes(0x4d, 0x5a, 0x90, 0x00), "text/plain")).toBe(false); // binary (NUL)
    expect(contentMatchesType(text("PK"), "application/x-msdownload")).toBe(false); // type not allowed at all
  });
});
