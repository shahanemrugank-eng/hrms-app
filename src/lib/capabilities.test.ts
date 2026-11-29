import { describe, expect, it } from "vitest";

import { CAPABILITIES, can } from "./capabilities";

describe("capabilities", () => {
  it("gives admins everything defined so far", () => {
    for (const cap of Object.keys(CAPABILITIES) as (keyof typeof CAPABILITIES)[]) {
      expect(can("admin", cap)).toBe(true);
    }
  });

  it("keeps management away from managers and members", () => {
    for (const role of ["manager", "member"] as const) {
      expect(can(role, "company.read")).toBe(true);
      expect(can(role, "company.settings")).toBe(false);
      expect(can(role, "people.manage")).toBe(false);
      expect(can(role, "audit.read")).toBe(false);
      expect(can(role, "support.grant")).toBe(false);
      expect(can(role, "people.private")).toBe(false);
      expect(can(role, "calendar.manage")).toBe(false);
      expect(can(role, "announcements.manage")).toBe(false);
      expect(can(role, "people.read")).toBe(true);
    }
  });

  it("denies when there is no role", () => {
    expect(can(null, "company.read")).toBe(false);
    expect(can(undefined, "company.read")).toBe(false);
  });
});
