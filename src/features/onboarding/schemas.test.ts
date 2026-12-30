import { describe, expect, it } from "vitest";

import { buildPayload, hasAadhaarLike, rowsFrom } from "./schemas";

const deps = { encrypt: (s: string) => `enc(${s})`, today: "2026-12-30" };
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.append(k, v);
  return f;
};

describe("Aadhaar guard", () => {
  it("finds 12-digit numbers with or without separators", () => {
    expect(hasAadhaarLike("1234 5678 9012")).toBe(true);
    expect(hasAadhaarLike("1234-5678-9012")).toBe(true);
    expect(hasAadhaarLike("my id 123456789012")).toBe(true);
    expect(hasAadhaarLike("12345678901")).toBe(false);
  });

  it("refuses an Aadhaar number in free text", () => {
    const r = buildPayload(
      "personal",
      form({ date_of_birth: "1995-05-01", address_current: "Flat 2, 1234 5678 9012 Road", same_address: "on" }),
      deps,
    );
    expect(r).toEqual({ ok: false, error: expect.stringContaining("Aadhaar") });
  });

  it("keeps only the last 4 digits", () => {
    expect(buildPayload("aadhaar", form({ aadhaar_last4: "9012" }), deps)).toEqual({
      ok: true,
      payload: { aadhaar_last4: "9012" },
    });
    expect(buildPayload("aadhaar", form({ aadhaar_last4: "123456789012" }), deps).ok).toBe(false);
  });
});

describe("personal", () => {
  it("copies the current address when the box is ticked", () => {
    const r = buildPayload(
      "personal",
      form({ date_of_birth: "1995-05-01", address_current: "12 MG Road, Pune", same_address: "on", blood_group: "" }),
      deps,
    );
    expect(r.ok && r.payload.address_permanent).toBe("12 MG Road, Pune");
  });

  it("needs a permanent address otherwise, and a real date", () => {
    expect(
      buildPayload("personal", form({ date_of_birth: "1995-05-01", address_current: "12 MG Road" }), deps).ok,
    ).toBe(false);
    expect(
      buildPayload(
        "personal",
        form({ date_of_birth: "1995-02-30", address_current: "12 MG Road", same_address: "on" }),
        deps,
      ).ok,
    ).toBe(false);
  });
});

describe("PAN and bank", () => {
  it("encrypts and keeps the last 4", () => {
    expect(buildPayload("pan", form({ pan: "abcde1234f" }), deps)).toEqual({
      ok: true,
      payload: { pan: "enc(ABCDE1234F)", pan_last4: "234F" },
    });
    expect(
      buildPayload(
        "bank",
        form({ bank_account: "001234567890", bank_account_confirm: "001234567890", ifsc: "hdfc0001234" }),
        deps,
      ),
    ).toEqual({
      ok: true,
      payload: { bank_account: "enc(001234567890)", bank_account_last4: "7890", ifsc: "HDFC0001234" },
    });
  });

  it("refuses a bad PAN, mismatched accounts and a bad IFSC", () => {
    expect(buildPayload("pan", form({ pan: "ABCD1234F" }), deps).ok).toBe(false);
    expect(
      buildPayload(
        "bank",
        form({ bank_account: "001234567890", bank_account_confirm: "001234567891", ifsc: "HDFC0001234" }),
        deps,
      ),
    ).toEqual({ ok: false, error: "The account numbers do not match" });
    expect(
      buildPayload(
        "bank",
        form({ bank_account: "001234567890", bank_account_confirm: "001234567890", ifsc: "HDFC1001234" }),
        deps,
      ).ok,
    ).toBe(false);
  });
});

describe("rows", () => {
  it("reads numbered rows and drops blank ones", () => {
    const f = form({
      "contacts.0.name": "Asha",
      "contacts.0.phone": "9876543210",
      "contacts.1.name": "",
      "contacts.1.scheme": "pf",
    });
    expect(rowsFrom(f, "contacts")).toEqual([{ name: "Asha", phone: "9876543210" }]);
  });
});

describe("nominees", () => {
  const nominee = (i: number, o: Record<string, string>) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [`nominees.${i}.${k}`, v]));

  it("needs shares that add up to 100 per scheme", () => {
    const ok = buildPayload(
      "nominees_pf",
      form({
        ...nominee(0, { scheme: "pf", name: "Asha", relationship: "Spouse", share_percent: "60.5" }),
        ...nominee(1, { scheme: "pf", name: "Ravi", relationship: "Son", share_percent: "39.5" }),
        ...nominee(2, { scheme: "eps", name: "Asha", relationship: "Spouse", share_percent: "100" }),
      }),
      deps,
    );
    expect(ok.ok).toBe(true);
    const bad = buildPayload(
      "nominees_pf",
      form(nominee(0, { scheme: "pf", name: "Asha", relationship: "Spouse", share_percent: "90" })),
      deps,
    );
    expect(bad).toEqual({ ok: false, error: "Shares for PF must add up to 100% (now 90%)" });
  });

  it("refuses a scheme from another form", () => {
    const r = buildPayload(
      "nominees_gratuity",
      form(nominee(0, { scheme: "pf", name: "Asha", relationship: "Spouse", share_percent: "100" })),
      deps,
    );
    expect(r.ok).toBe(false);
  });

  it("needs a guardian for a minor (judged on the company's today)", () => {
    const minor = nominee(0, { name: "Ravi", relationship: "Son", date_of_birth: "2008-12-31", share_percent: "100" });
    expect(buildPayload("nominees_gratuity", form(minor), deps)).toEqual({
      ok: false,
      error: "A nominee under 18 needs a guardian",
    });
    expect(buildPayload("nominees_gratuity", form({ ...minor, "nominees.0.guardian_name": "Asha" }), deps).ok).toBe(
      true,
    );
    const adult = nominee(0, { name: "Ravi", relationship: "Son", date_of_birth: "2008-12-30", share_percent: "100" });
    expect(buildPayload("nominees_gratuity", form(adult), deps).ok).toBe(true);
  });

  it("ESI family members have no shares", () => {
    const r = buildPayload("nominees_esi", form(nominee(0, { name: "Asha", relationship: "Spouse" })), deps);
    expect(r.ok).toBe(true);
  });
});

describe("history", () => {
  it("allows none, and refuses an end before the start", () => {
    expect(buildPayload("history", form({}), deps)).toEqual({ ok: true, payload: { jobs: [] } });
    const r = buildPayload(
      "history",
      form({ "jobs.0.employer": "Acme", "jobs.0.from_date": "2024-05-01", "jobs.0.to_date": "2023-01-01" }),
      deps,
    );
    expect(r.ok).toBe(false);
  });
});
