import { describe, expect, it } from "vitest";

import { privateSchema, validateRows } from "./schemas";

describe("employee rows", () => {
  it("accepts a good row and normalises it", () => {
    const { rows, errors } = validateRows([
      { email: " Asha@Example.com ", full_name: "Asha Rao", code: "E10", join_date: "2026-04-01", work_state: "mh" },
    ]);
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ email: "asha@example.com", code: "E10", work_state: "MH" });
  });

  it("reports every problem with its row and field", () => {
    const { errors } = validateRows([
      { email: "ok@x.com", code: "E1", join_date: "2026-04-01" },
      { email: "nope", code: "bad code!", join_date: "2026-02-30", work_state: "Maharashtra" },
    ]);
    expect(errors.map((e) => `${e.row}:${e.field}`).sort()).toEqual([
      "2:code",
      "2:email",
      "2:join_date",
      "2:work_state",
    ]);
  });

  it("neutralises formulas in free text", () => {
    const { rows } = validateRows([
      { email: "a@x.com", code: "E1", join_date: "2026-04-01", full_name: "=cmd()", designation: "+SUM(1)" },
    ]);
    expect(rows[0]).toMatchObject({ full_name: "'=cmd()", designation: "'+SUM(1)" });
  });
});

describe("private details", () => {
  it("validates Indian identifiers", () => {
    const ok = privateSchema.safeParse({
      date_of_birth: "1990-05-05",
      pan: "abcde1234f",
      bank_account: "123456789012",
      ifsc: "hdfc0001234",
      uan: "100200300400",
      esi_number: "1234567890",
    });
    expect(ok.success && ok.data.pan).toBe("ABCDE1234F");
    expect(
      privateSchema.safeParse({
        date_of_birth: "",
        pan: "ABCD1234F",
        bank_account: "",
        ifsc: "",
        uan: "",
        esi_number: "",
      }).success,
    ).toBe(false);
  });
});
