import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { addEmployees, admin, createCompany, createUser, enrollMfa, PASSWORD, signIn, uniq } from "./helpers";

test.describe.configure({ mode: "serial", timeout: 120_000 });
test.skip(({ isMobile }) => isMobile, "desktop only");

const todayIst = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const mondayOf = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

test("dashboards and reports show each role what its screens show", async ({ page, browser }) => {
  const db = admin();
  const co = await createCompany();
  const managerEmail = `${uniq("rm")}@e2e.local`;
  const managerId = await createUser(managerEmail, "Mira Manager");
  await db.from("memberships").insert({ company_id: co.id, user_id: managerId, role: "manager" });
  const ids = await addEmployees(co.id, [
    { userId: co.adminId, code: "A1" },
    { userId: managerId, code: "T1", managerCode: "A1" },
    { userId: co.memberId, code: "M1", managerCode: "T1" },
  ]);
  // Two hours of meetings today for the manager and the member.
  const today = todayIst();
  const { data: cat } = await db
    .from("time_categories")
    .select("id")
    .eq("company_id", co.id)
    .eq("name", "Meeting")
    .single();
  for (const code of ["T1", "M1"]) {
    const { data: ts } = await db
      .from("timesheets")
      .insert({ company_id: co.id, employee_id: ids.get(code)!, week_start: mondayOf(today) })
      .select("id")
      .single();
    const { error } = await db.from("time_entries").insert({
      company_id: co.id,
      timesheet_id: ts!.id,
      employee_id: ids.get(code)!,
      work_date: today,
      category_id: cat!.id,
      minutes: 120,
    });
    if (error) throw error;
  }

  // Member: their own day on Home, and only themselves in the time report.
  await signIn(page, co.memberEmail);
  await expect(page.getByTestId("dash-today")).toContainText("2:00");
  await expect(page.getByText("Waiting for you")).toHaveCount(0); // no team section
  await page.getByRole("link", { name: "Reports", exact: true }).first().click();
  const table = page.getByTestId("report-table");
  await expect(table).toContainText("Max Member");
  await expect(table).not.toContainText("Mira Manager");

  // Manager: their team.
  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await signIn(mp, managerEmail);
  await expect(mp.getByTestId("dash-approvals")).toBeVisible();
  await mp.goto("/reports?r=time");
  await expect(mp.getByTestId("report-table")).toContainText("Mira Manager");
  await expect(mp.getByTestId("report-table")).toContainText("Max Member");
  await ctx.close();

  // Admin: the company section, and a CSV export of everyone.
  const actx = await browser.newContext();
  const ap = await actx.newPage();
  await signIn(ap, co.adminEmail);
  await enrollMfa(ap);
  await expect(ap.getByTestId("dash-headcount")).toContainText("3");
  await ap.goto("/reports?r=time");
  const download = ap.waitForEvent("download");
  await ap.getByRole("button", { name: "Download CSV" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv).toContain("T1,Mira Manager,(Meeting),2");
  expect(csv).toContain("M1,Max Member,(Meeting),2");
  await actx.close();
});

test("five wrong passwords lock sign-in for that account", async ({ page }) => {
  const email = `${uniq("rl")}@e2e.local`;
  await createUser(email, "Rita Limit");
  await page.goto("/sign-in");
  for (let i = 0; i < 5; i++) {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(`wrong-${i}`);
    // Wait for each attempt to finish: the message from the previous one is still on screen.
    await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/sign-in")),
      page.getByRole("button", { name: /sign in/i }).click(),
    ]);
    await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
    // React clears the form after the action; typing before that is lost and the next click submits nothing.
    await expect(page.getByLabel("Email")).toHaveValue("");
  }
  // Even the right password is refused now.
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByText("Too many attempts. Please wait a few minutes and try again.")).toBeVisible();
});

test("security headers are sent", async ({ request }) => {
  const res = await request.get("/sign-in");
  const h = res.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["x-powered-by"]).toBeUndefined();
});
