import { describe, expect, it } from "vitest";

import { describeWeeklyOffs, letterFields, letterReference, renderLetter, type LetterFacts } from "./letters";

const facts = (
  over: Partial<LetterFacts["employee"]> = {},
  wages: LetterFacts["wages"] | undefined = undefined,
): LetterFacts => ({
  company: {
    legal_name: "Acme Private Limited",
    registered_address: "1 Nariman Point, Mumbai",
    registration_no: "U12345MH2020PTC123456",
    signatory_name: "Meera Rao",
    signatory_designation: "Director",
  },
  employee: {
    name: "Asha Kulkarni",
    code: "E009",
    address: "12 MG Road, Pune",
    designation: "Engineer",
    department: null,
    grade: "L2",
    skill_category: "highly_skilled",
    employment_type: "probation",
    join_date: "2027-01-04",
    work_state: "MH",
    probation_end: "2027-07-03",
    contract_end: null,
    notice_days: 30,
    ...over,
  },
  wages:
    wages === undefined
      ? {
          lines: [
            { label: "Basic", amount: "25000.00" },
            { label: "HRA", amount: "12500.50" },
          ],
          pf: true,
          esi: false,
        }
      : wages,
  work: { hours_per_day: 8, weekly_offs: { "0": "all", "6": [2, 4] } },
  leave: [
    { name: "Earned leave", annual_quota: 18 },
    { name: "Unpaid", annual_quota: 0 },
  ],
  exit: null,
  letter: { reference: "APT/E009/20261230-1", date: "2026-12-30" },
});

describe("letterFields", () => {
  it("fills every placeholder", () => {
    const { values, missing } = letterFields("appointment", facts());
    expect(missing).toEqual([]);
    expect(values["wages.gross"]).toBe("Rs. 37,500.50");
    expect(values["wages.lines"]).toContain("HRA: Rs. 12,500.50 a month");
    expect(values["work.weekly_offs"]).toBe("Sunday; Saturday (2nd and 4th)");
    expect(values["leave.entitlement"]).toBe("Earned leave 18 days a year");
    expect(values["employee.skill_category"]).toBe("Highly skilled");
    expect(values["employee.term_line"]).toContain("probation until");
    expect(values["benefits.pf"]).toBe("applies");
    expect(values["benefits.esi"]).toBe("does not apply");
  });

  it("lists what is missing before a letter can be issued", () => {
    const { missing } = letterFields("appointment", facts({ address: null, grade: null }, null));
    expect(missing).toEqual([
      "Employee's current address (personal details)",
      "Grade",
      "Salary structure in force on the join date",
    ]);
    expect(letterFields("confirmation", facts({ probation_end: null })).missing).toEqual(["Probation end date"]);
  });

  it("mentions the contract end for fixed-term staff", () => {
    const { values } = letterFields(
      "appointment",
      facts({ employment_type: "fixed_term", contract_end: "2027-12-31" }),
    );
    expect(values["employee.term_line"]).toContain("contract ends");
  });
});

describe("renderLetter", () => {
  it("substitutes and reports unknown fields", () => {
    expect(
      renderLetter("Dear {{employee.name}}, {{ letter.date }} {{employee.salary}}", {
        "employee.name": "Asha",
        "letter.date": "30 Dec 2026",
      }),
    ).toEqual({ text: "Dear Asha, 30 Dec 2026 ", unknown: ["employee.salary"] });
  });
});

describe("helpers", () => {
  it("formats references the database accepts", () => {
    const ref = letterReference("confirmation", "e/009", "2027-07-03", 2);
    expect(ref).toBe("CNF/E009/20270703-2");
    expect(ref).toMatch(/^[A-Z0-9][A-Z0-9/_-]{2,60}$/);
  });

  it("describes no weekly offs", () => {
    expect(describeWeeklyOffs({})).toBe("None");
  });
});
