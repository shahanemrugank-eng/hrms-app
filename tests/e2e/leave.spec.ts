import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { addEmployees, admin, createCompany, createUser, PASSWORD, signIn, uniq } from "./helpers";

test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "desktop only");

/** A Monday at least `minDays` from today, as YYYY-MM-DD (dates in UTC are fine for date-only values). */
function futureMonday(minDays: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + minDays);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
function plus(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Company with admin -> manager -> member, a CL type with `quota` days, credited for this year. */
async function leaveCompany(quota = 12) {
  const company = await createCompany();
  const db = admin();
  const managerEmail = `${uniq("mgr")}@e2e.local`;
  const managerId = await createUser(managerEmail, "Mona Manager");
  await db.from("memberships").insert({ company_id: company.id, user_id: managerId, role: "manager" });
  const ids = await addEmployees(company.id, [
    { userId: company.adminId, code: "A1" },
    { userId: managerId, code: "G1", managerCode: "A1" },
    { userId: company.memberId, code: "M1", managerCode: "G1" },
  ]);
  // Start the leave year this month, so dates weeks ahead are always in the same (credited) leave year.
  await db
    .from("companies")
    .update({ settings: { leave_year_start_month: String(new Date().getUTCMonth() + 1) } })
    .eq("id", company.id);
  const { data: type, error } = await db
    .from("leave_types")
    .insert({ company_id: company.id, name: "Casual leave", code: "CL", annual_quota: quota, accrual: "yearly" })
    .select("id")
    .single();
  if (error) throw error;
  const credit = await db.rpc("run_leave_accrual", { p_company: company.id });
  if (credit.error) throw credit.error;
  return { ...company, managerEmail, typeId: type.id as string, ids };
}

async function userClient(email: string) {
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  return c;
}

test("apply, see days and balance, approve from the inbox, cancel", async ({ page, browser }) => {
  const co = await leaveCompany(12);
  const from = futureMonday(14);
  const to = plus(from, 2); // Mon-Wed = 3 working days

  await signIn(page, co.memberEmail);
  await page.goto("/leave");
  await expect(page.getByLabel("CL available")).toHaveText("12");
  // The day preview runs only once the form has hydrated: typing earlier can be reset by hydration.
  await expect(page.getByTestId("days-counted")).toBeVisible();
  await page.getByLabel("From", { exact: true }).fill(from);
  await page.getByLabel("To", { exact: true }).fill(to);
  await expect(page.getByTestId("days-counted")).toHaveText("3");
  await expect(page.getByText("12 available → 9 after")).toBeVisible();
  await page.getByLabel("Reason (optional)").fill("Family trip");
  await page.getByRole("button", { name: "Request leave" }).click();
  await expect(page.getByText("Leave requested")).toBeVisible();
  await expect(page.getByLabel("CL available")).toHaveText("9"); // 12 - 3 pending
  await expect(page.getByRole("listitem").filter({ hasText: "3 day(s)" })).toContainText("Pending");

  // The manager approves from the inbox.
  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await signIn(mp, co.managerEmail);
  await mp.goto("/approvals");
  const item = mp.getByRole("listitem", { name: /Leave request from Max Member/ });
  await expect(item).toContainText("Family trip");
  await item.getByRole("button", { name: "Approve" }).click();
  await expect(mp.getByText("Nothing waiting for you")).toBeVisible();
  await ctx.close();

  await page.reload();
  await expect(page.getByRole("listitem").filter({ hasText: "3 day(s)" })).toContainText("Approved");
  await expect(page.getByLabel("CL available")).toHaveText("9");

  // Future approved leave: the member may cancel it; the balance comes back.
  await page.getByRole("listitem").filter({ hasText: "3 day(s)" }).getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel leave" }).click();
  await expect(page.getByLabel("CL available")).toHaveText("12");
  await page.getByText("Balance history").click();
  await expect(page.getByRole("group").getByRole("listitem").filter({ hasText: "Leave cancelled" })).toContainText(
    "+3",
  );
});

test("two simultaneous requests cannot overspend; double approval writes one debit", async () => {
  const co = await leaveCompany(3);
  const member = await userClient(co.memberEmail);
  const first = futureMonday(21);
  const second = plus(first, 7);

  // 3 days available; two 2-day requests at the same moment: exactly one may succeed.
  const apply = (from: string) =>
    member.rpc("apply_leave", { p_company: co.id, p_type: co.typeId, p_from: from, p_to: plus(from, 1) });
  const results = await Promise.all([apply(first), apply(second)]);
  const ok = results.filter((r) => !r.error);
  const refused = results.filter((r) => r.error);
  expect(ok).toHaveLength(1);
  expect(refused).toHaveLength(1);
  expect(refused[0]!.error!.message).toMatch(/Not enough Casual leave/);

  // The manager double-clicks Approve: two calls at once, one debit.
  const manager = await userClient(co.managerEmail);
  const requestId = ok[0]!.data as string;
  const decisions = await Promise.all([
    manager.rpc("decide_leave", { p_request: requestId, p_approve: true }),
    manager.rpc("decide_leave", { p_request: requestId, p_approve: true }),
  ]);
  expect(decisions.filter((d) => !d.error)).toHaveLength(1);
  const { data: debits } = await admin()
    .from("leave_ledger")
    .select("delta")
    .eq("request_id", requestId)
    .eq("kind", "debit");
  expect(debits).toEqual([{ delta: -2 }]);
});
