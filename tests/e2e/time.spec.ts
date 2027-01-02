import { expect, test } from "@playwright/test";

import { addEmployees, admin, createCompany, createUser, enrollMfa, signIn, uniq } from "./helpers";

test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "desktop only");

/** admin -> manager -> member, all employees. */
async function timeCompany() {
  const company = await createCompany();
  const db = admin();
  const managerEmail = `${uniq("tm")}@e2e.local`;
  const managerId = await createUser(managerEmail, "Tara Manager");
  await db.from("memberships").insert({ company_id: company.id, user_id: managerId, role: "manager" });
  await addEmployees(company.id, [
    { userId: company.adminId, code: "A1" },
    { userId: managerId, code: "T1", managerCode: "A1" },
    { userId: company.memberId, code: "M1", managerCode: "T1" },
  ]);
  return { ...company, managerEmail };
}

/** Today in India (the company time zone), as YYYY-MM-DD, and its short day label as the grid shows it ("Sat 02"). */
function todayIst() {
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const d = new Date(`${iso}T00:00:00Z`);
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()];
  return { iso, label: `${day} ${iso.slice(8)}` };
}

test("log a day, submit, approve, and the week locks", async ({ page, browser }) => {
  const co = await timeCompany();
  const today = todayIst();

  await signIn(page, co.memberEmail);
  await page.goto("/time");
  await page.getByLabel("Add a row").first().selectOption({ label: "Meeting" });
  const cell = page.getByLabel(`Meeting, ${today.label}`).first();
  await cell.fill("abc");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Fix the highlighted cells")).toBeVisible();
  await cell.fill("2:30");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(`Meeting, ${today.label}`).first()).toHaveValue("2:30");

  await page.getByRole("button", { name: "Submit week" }).click();
  await expect(page.getByText("Week submitted")).toBeVisible();
  await expect(page.getByRole("button", { name: "Withdraw" })).toBeVisible();
  await expect(page.getByLabel(`Meeting, ${today.label}`)).toHaveCount(0); // read-only now

  // The manager approves from the inbox.
  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await signIn(mp, co.managerEmail);
  await mp.goto("/approvals");
  const item = mp.getByRole("listitem", { name: /Timesheet request from Max Member/ });
  await expect(item).toContainText("2:30 logged");
  await item.getByRole("button", { name: "Approve" }).click();
  await expect(mp.getByText("Week approved")).toBeVisible();
  await ctx.close();

  await page.reload();
  await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit week" })).toHaveCount(0);
  await expect(page.getByText("Approved weeks are locked.")).toBeVisible();
  await page.goto("/notifications");
  await expect(page.getByText(/Your week of .* was approved/)).toBeVisible();
});

test("the top-bar timer starts and stops", async ({ page }) => {
  const co = await timeCompany();
  await signIn(page, co.memberEmail);
  await page.getByRole("button", { name: "Start timer" }).click();
  await page.getByRole("menuitem", { name: "Training" }).click();
  await expect(page.getByRole("timer", { name: "Timer: Training" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("timer", { name: "Timer: Training" })).toBeVisible(); // it survives a reload
  await page.getByRole("button", { name: "Stop timer" }).click();
  await expect(page.getByText(/^Logged \d+:\d\d$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start timer" })).toBeVisible();
});

test("a missing day is listed, never an absence until an admin confirms one", async ({ page, browser }) => {
  const co = await timeCompany();
  const db = admin();
  // The member logged nothing for the last two weeks: there must be missing days and no absences.
  const { data: member } = await db.from("employees").select("id").eq("company_id", co.id).eq("code", "M1").single();
  const { count: before } = await db
    .from("absences")
    .select("id", { count: "exact", head: true })
    .eq("employee_id", member!.id);
  expect(before).toBe(0);

  await signIn(page, co.adminEmail);
  await enrollMfa(page);
  await page.goto("/time/team");
  const missing = page.getByRole("listitem").filter({ hasText: "Max Member" }).first();
  await expect(missing).toContainText("8:00 expected");
  await missing.getByRole("button", { name: "Mark absent…" }).click();
  await missing.getByLabel("Reason").fill("Did not come in, confirmed with the manager");
  await missing.getByRole("button", { name: "Confirm absence" }).click();
  await expect(page.getByText("Absence confirmed")).toBeVisible();

  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await signIn(mp, co.memberEmail);
  await mp.goto("/time/absences");
  await expect(mp.getByText("Did not come in, confirmed with the manager")).toBeVisible();
  await mp.goto("/notifications");
  await expect(mp.getByText(/An absence was recorded for/)).toBeVisible();
  await ctx.close();
});
