import { describe, expect, it } from "vitest";

import { dueGroup, projectSchema, statusSchema, taskSchema } from "./schemas";

const id = "11111111-1111-4111-8111-111111111111";

describe("work schemas", () => {
  it("normalises project codes and checks dates", () => {
    expect(projectSchema.parse({ companyId: id, name: "Website", code: "web" }).code).toBe("WEB");
    expect(projectSchema.safeParse({ companyId: id, name: "X", code: "1A" }).success).toBe(false);
    expect(
      projectSchema.safeParse({ companyId: id, name: "X", code: "XX", startDate: "2026-05-01", endDate: "2026-04-01" })
        .success,
    ).toBe(false);
  });

  it("converts estimate hours to minutes", () => {
    expect(taskSchema.parse({ companyId: id, projectId: id, title: "T", estimateHours: "1.5" }).estimateHours).toBe(90);
    expect(taskSchema.parse({ companyId: id, projectId: id, title: "T", estimateHours: "" }).estimateHours).toBeNull();
    expect(taskSchema.safeParse({ companyId: id, projectId: id, title: "T", estimateHours: "-2" }).success).toBe(false);
  });

  it("requires a reason when blocked", () => {
    expect(statusSchema.safeParse({ status: "blocked" }).success).toBe(false);
    expect(statusSchema.safeParse({ status: "blocked", blockedReason: "Waiting for copy" }).success).toBe(true);
    expect(statusSchema.safeParse({ status: "done" }).success).toBe(true);
  });

  it("groups tasks by due date", () => {
    expect(dueGroup("2026-11-28", "2026-11-29")).toBe("overdue");
    expect(dueGroup("2026-11-29", "2026-11-29")).toBe("today");
    expect(dueGroup("2026-12-01", "2026-11-29")).toBe("later");
    expect(dueGroup(null, "2026-11-29")).toBe("later");
  });
});
