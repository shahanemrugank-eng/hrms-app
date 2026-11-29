import { createCipheriv, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";

import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

import { encryptWithKey } from "../../src/lib/crypto/pii-core";
import { addEmployees, admin, createCompany, createUser, enrollMfa, PASSWORD, signIn, uniq } from "./helpers";

test.describe.configure({ mode: "serial", timeout: 120_000 });
test.skip(({ isMobile }) => isMobile, "desktop only");

/** Last month in India, as "YYYY-MM" and its long name. */
function lastMonth() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  const ym = d.toISOString().slice(0, 7);
  return { ym, name: new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(d) };
}

const encrypt = (plain: string) =>
  encryptWithKey(plain, Buffer.from(process.env.PII_ENCRYPTION_KEY!, "base64"), { createCipheriv, randomBytes });

let unverifyAfter = false;
test.afterEach(async () => {
  if (unverifyAfter) {
    await admin()
      .from("statutory_rules")
      .update({ verified_by: null, verified_on: null })
      .eq("verified_by", "E2E Accountant");
    unverifyAfter = false;
  }
});

test("salary to payslip: blockers, compute, approval waits for verified rules, pay, and only the employee sees it", async ({
  page,
  browser,
}) => {
  const db = admin();
  const co = await createCompany();
  const managerEmail = `${uniq("pm")}@e2e.local`;
  const managerId = await createUser(managerEmail, "Mira Manager");
  await db.from("memberships").insert({ company_id: co.id, user_id: managerId, role: "manager" });
  const ids = await addEmployees(co.id, [
    { userId: co.adminId, code: "A1" },
    { userId: managerId, code: "T1", managerCode: "A1" },
    { userId: co.memberId, code: "M1", managerCode: "T1" },
  ]);
  const month = lastMonth();
  // The admin's and manager's salaries and everyone's bank details except the member's are set up directly.
  const { data: comps } = await db.from("salary_components").select("id, code").eq("company_id", co.id);
  for (const code of ["A1", "T1"]) {
    const { data: st } = await db
      .from("salary_structures")
      .insert({ company_id: co.id, employee_id: ids.get(code)!, effective_from: "2025-01-01", pt_category: "exempt" })
      .select("id")
      .single();
    await db
      .from("structure_lines")
      .insert(
        comps!.map((c) => ({
          structure_id: st!.id,
          company_id: co.id,
          component_id: c.id,
          monthly_amount: c.code === "BASIC" ? 40000 : 20000,
        })),
      );
    await db
      .from("employee_private")
      .upsert({
        employee_id: ids.get(code)!,
        company_id: co.id,
        bank_account: encrypt("111122223333"),
        bank_account_last4: "3333",
        ifsc: "HDFC0000001",
      });
  }

  // 1. The admin sets the member's salary.
  await signIn(page, co.adminEmail);
  await enrollMfa(page);
  await page.goto(`/payroll/salaries/${ids.get("M1")}`);
  await page.getByLabel("Effective from").fill("2025-01-01");
  await page.getByLabel("Basic (monthly)").fill("15000");
  await page.getByLabel("House rent allowance (monthly)").fill("6000");
  await page.getByLabel("Special allowance (monthly)").fill("9000");
  await page.getByLabel("Professional tax").selectOption("exempt");
  await page.getByRole("button", { name: "Save salary" }).click();
  await expect(page.getByText("Salary from 1 Jan 2025 saved")).toBeVisible();

  // 2. Start last month's payroll: the member's missing bank details block it.
  await page.goto("/payroll");
  await page.getByLabel("Month").fill(month.ym);
  await page.getByRole("button", { name: "Start payroll" }).click();
  await expect(page.getByRole("heading", { name: `Payroll for ${month.name}` })).toBeVisible();
  await expect(page.getByTestId("blockers")).toContainText("Bank account or IFSC missing");
  await expect(page.getByRole("button", { name: "Compute" })).toBeDisabled();
  await db
    .from("employee_private")
    .upsert({
      employee_id: ids.get("M1")!,
      company_id: co.id,
      bank_account: encrypt("999988887777"),
      bank_account_last4: "7777",
      ifsc: "SBIN0000001",
    });
  await page.reload();

  // 3. Compute: the member's payslip is spec case 1 (gross 30,000, PF 1,800, ESI 113, net 28,087).
  await page.getByRole("button", { name: "Compute" }).click();
  await expect(page.getByText("Computed 3 payslips")).toBeVisible();
  const row = page.getByTestId("payroll-item").filter({ hasText: "Max Member" });
  await expect(row).toContainText("₹30,000");
  await expect(row).toContainText("₹28,087");

  // 4. Review; approval waits for the rules to be verified.
  await page.getByRole("button", { name: "Mark reviewed" }).click();
  await expect(page.getByText("Marked reviewed")).toBeVisible();
  await expect(page.getByText(/Approval is blocked until an accountant verifies/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toBeDisabled();
  // Verification is global: record it for this test only, and undo it afterwards (below).
  await db
    .from("statutory_rules")
    .update({ verified_by: "E2E Accountant", verified_on: "2026-01-01" })
    .is("company_id", null)
    .is("verified_on", null);
  unverifyAfter = true;
  await page.reload();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Payroll approved; the month is now locked")).toBeVisible();

  // 5. The bank file has the decrypted account and net pay.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Bank file" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv).toContain("M1,Max Member,999988887777,SBIN0000001,28087.00");

  // 6. Paid: the member sees their payslip, as a PDF.
  await page.getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByText("Marked paid; employees can see their payslips")).toBeVisible();

  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await signIn(mp, co.memberEmail);
  await mp.goto("/payslips");
  const slip = mp.getByRole("row").filter({ hasText: month.name });
  await expect(slip).toContainText("₹28,087");
  const href = await slip.getByRole("link", { name: "Payslip (PDF)" }).getAttribute("href");
  const pdf = await mp.request.get(href!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // 7. Nobody else's salary: not the screens, the API, or another payslip.
  await mp.goto("/payroll");
  await expect(mp).not.toHaveURL(/\/payroll/);
  const { data: adminItem } = await db.from("payroll_items").select("id").eq("employee_id", ids.get("A1")!).single();
  expect((await mp.request.get(`/api/payslips/${adminItem!.id}`)).status()).toBe(404);
  await ctx.close();

  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  await anon.auth.signInWithPassword({ email: managerEmail, password: PASSWORD });
  const { data: seen } = await anon.from("payroll_items").select("employee_id");
  expect(seen).toEqual([{ employee_id: ids.get("T1") }]); // their own payslip only, not their report's
  const { data: salaries } = await anon.from("structure_lines").select("monthly_amount");
  expect(salaries).toEqual([]);
});
