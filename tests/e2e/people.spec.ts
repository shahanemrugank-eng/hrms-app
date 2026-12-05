import { expect, test } from "@playwright/test";

import { addEmployees, admin, createCompany, enrollMfa, linkFromEmail, PASSWORD, signIn, uniq } from "./helpers";

test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "desktop only");

test("add a person: invited, sets a password from the email, appears in the directory", async ({ page, browser }) => {
  const company = await createCompany();
  await addEmployees(company.id, [{ userId: company.adminId, code: "A1", designation: "Founder" }]);
  await signIn(page, company.adminEmail);
  await enrollMfa(page);

  await page.goto("/people/new");
  const email = `${uniq("hire")}@e2e.local`;
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Full name").fill("Hari Hire");
  await page.getByLabel("Employee code").fill("H1");
  await page.getByLabel("Join date").fill("2026-04-01");
  await page.getByLabel("Manager").selectOption("A1");
  await page.getByLabel("Employee code").fill("bad code!");
  await page.getByRole("button", { name: "Add and invite" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Use letters, digits");
  await expect(page.getByLabel("Email")).toHaveValue(email); // nothing typed was lost
  await page.getByLabel("Employee code").fill("H1");
  await page.getByRole("button", { name: "Add and invite" }).click();
  await expect(page).toHaveURL(/\/people$/);
  const row = page.getByRole("row").filter({ hasText: "Hari Hire" });
  await expect(row).toContainText("Invited");

  // The new person accepts and chooses a password.
  const invite = await linkFromEmail(email, "/invite/");
  const ctx = await browser.newContext();
  const ip = await ctx.newPage();
  await ip.goto(invite);
  await ip.getByLabel("Full name").fill("Hari Hire");
  await ip.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await ip.getByLabel("Confirm password").fill(PASSWORD);
  await ip.getByRole("button", { name: "Create account and join" }).click();
  await expect(ip.getByRole("heading", { name: "Welcome, Hari" })).toBeVisible();
  await ip.goto("/people");
  await expect(ip.getByRole("row").filter({ hasText: "Hari Hire" })).toContainText("Active");
  await ctx.close();
});

test("CSV import: a bad row imports nothing; the fixed file imports everyone", async ({ page }) => {
  const company = await createCompany();
  await addEmployees(company.id, [{ userId: company.adminId, code: "A1" }]);
  await signIn(page, company.adminEmail);
  await enrollMfa(page);
  await page.goto("/people/import");

  const a = `${uniq("csv")}@e2e.local`;
  const b = `${uniq("csv")}@e2e.local`;
  const header = "email,full_name,code,department,designation,manager_code,work_state,work_week,join_date";
  const bad = [
    header,
    `${a},Csv One,C1,,=HYPERLINK("x"),A1,MH,,2026-04-01`,
    `${b},Csv Two,C2,,,C1,MH,,2026-02-30`,
  ].join("\n");
  await page
    .getByLabel("2. Choose the CSV")
    .setInputFiles({ name: "bad.csv", mimeType: "text/csv", buffer: Buffer.from(bad) });
  await expect(page.getByRole("status")).toContainText("nothing will be imported");
  await expect(page.getByRole("row").filter({ hasText: b })).toContainText("join_date");
  await expect(page.getByRole("button", { name: /Import 2 people/ })).toBeDisabled();
  const { count } = await admin()
    .from("employees")
    .select("id", { count: "exact", head: true })
    .eq("company_id", company.id);
  expect(count).toBe(1);

  const good = bad.replace("2026-02-30", "2026-04-02");
  await page
    .getByLabel("2. Choose the CSV")
    .setInputFiles({ name: "good.csv", mimeType: "text/csv", buffer: Buffer.from(good) });
  await expect(page.getByRole("status")).toContainText("no problems found");
  await page.getByRole("button", { name: /Import 2 people/ }).click();
  await expect(page).toHaveURL(/\/people$/);
  await expect(page.getByRole("row").filter({ hasText: "Csv Two" })).toContainText("Csv One"); // manager from the same file

  const { data } = await admin()
    .from("employees")
    .select("designation")
    .eq("company_id", company.id)
    .eq("code", "C1")
    .single();
  expect(data?.designation).toBe(`'=HYPERLINK("x")`); // formula neutralised
});

test("private details: encrypted, last four shown, hidden from managers; documents via short links", async ({
  page,
  browser,
}) => {
  const company = await createCompany();
  const ids = await addEmployees(company.id, [
    { userId: company.adminId, code: "A1" },
    { userId: company.memberId, code: "M1", managerCode: "A1" },
  ]);
  const memberEmployee = ids.get("M1")!;

  await signIn(page, company.adminEmail);
  await enrollMfa(page);
  await page.goto(`/people/${memberEmployee}?tab=private`);
  await page.getByLabel("PAN").fill("ABCDE1234F");
  await page.getByLabel("Bank account number").fill("123456789012");
  await page.getByLabel("IFSC").fill("HDFC0001234");
  await page.getByRole("button", { name: "Save private details" }).click();
  await expect(page.getByText("•••••• 234F")).toBeVisible();
  await expect(page.getByText("•••• 9012")).toBeVisible();
  await expect(page.getByText("ABCDE1234F")).toHaveCount(0);

  const { data: stored } = await admin()
    .from("employee_private")
    .select("pan, bank_account")
    .eq("employee_id", memberEmployee)
    .single();
  expect(stored?.pan).toMatch(/^v1:/);
  expect(stored?.pan).not.toContain("ABCDE1234F");
  expect(stored?.bank_account).not.toContain("123456789012");

  // A document, opened through a signed link.
  await page.goto(`/people/${memberEmployee}?tab=documents`);
  await page.getByLabel("Title").fill("Offer letter");
  await page
    .getByLabel("File", { exact: true })
    .setInputFiles({ name: "offer.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") });
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText("Document uploaded")).toBeVisible();
  // The new tab may show the PDF or download it (headless Chromium has no PDF viewer), so check the link it
  // was given rather than the tab: a short-lived signed URL that serves the file.
  const signed = page
    .context()
    .waitForEvent("request", (r) => /\/storage\/v1\/object\/sign\/employee-documents\/.+token=/.test(r.url()));
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Open", exact: true }).click();
  const url = (await signed).url();
  await (await popup).close();
  const file = await page.request.get(url);
  expect(file.status()).toBe(200);
  expect((await file.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // The employee sees their own private tab but cannot edit; a colleague sees no private tab at all.
  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await signIn(mp, company.memberEmail);
  await mp.goto(`/people/${memberEmployee}?tab=private`);
  await expect(mp.getByText("•••••• 234F")).toBeVisible();
  await expect(mp.getByRole("button", { name: "Save private details" })).toHaveCount(0);
  await mp.goto(`/people/${ids.get("A1")}?tab=private`);
  await expect(mp.getByRole("navigation", { name: "Profile sections" })).toHaveCount(0);
  await ctx.close();
});

test("deactivating a manager asks who their reports move to", async ({ page }) => {
  const company = await createCompany();
  const db = admin();
  const bossEmail = `${uniq("boss")}@e2e.local`;
  const { data: u } = await db.auth.admin.createUser({
    email: bossEmail,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: "Bea Boss" },
  });
  await db.from("memberships").insert({ company_id: company.id, user_id: u.user!.id, role: "manager" });
  await addEmployees(company.id, [
    { userId: company.adminId, code: "A1" },
    { userId: u.user!.id, code: "B1", managerCode: "A1" },
    { userId: company.memberId, code: "M1", managerCode: "B1" },
  ]);

  await signIn(page, company.adminEmail);
  await enrollMfa(page);
  await page.goto("/settings/users");
  const row = page.getByRole("row").filter({ hasText: bossEmail });
  await row.getByRole("button", { name: "Deactivate" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByText("This person manages others")).toBeVisible();
  await row.getByLabel("New manager for their reports").selectOption({ label: "Ada Admin (A1)" });
  await row.getByRole("button", { name: "Move reports and deactivate" }).click();
  await expect(page.getByText("User deactivated")).toBeVisible();

  const { data } = await db
    .from("employees")
    .select("manager_id")
    .eq("company_id", company.id)
    .eq("code", "M1")
    .single();
  const { data: a1 } = await db.from("employees").select("id").eq("company_id", company.id).eq("code", "A1").single();
  expect(data?.manager_id).toBe(a1?.id);
});

test("work week with alternate Saturdays and a state holiday", async ({ page }) => {
  const company = await createCompany();
  await signIn(page, company.adminEmail);
  await enrollMfa(page);

  await page.goto("/settings/work-weeks");
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Add work week" }) });
  await form.getByLabel("Name").fill("Alt Saturdays");
  await form.getByRole("combobox", { name: "Saturday" }).selectOption("some");
  await form.getByRole("button", { name: "Add work week" }).click();
  await expect(page.getByText("Off: Sunday, 2nd & 4th Saturday")).toBeVisible();

  await page.goto("/holidays?year=2026");
  await page.getByLabel("Date").fill("2026-05-01");
  await page.getByLabel("Name").fill("Maharashtra Day");
  await page.getByLabel("State").fill("mh");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Maharashtra Day" })).toContainText("MH");
});
