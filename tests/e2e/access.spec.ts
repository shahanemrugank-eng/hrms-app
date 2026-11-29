import { expect, test } from "@playwright/test";

import {
  admin,
  createCompany,
  createUser,
  enrollMfa,
  linkFromEmail,
  PASSWORD,
  signIn,
  uniq,
  urlFromEmail,
} from "./helpers";

// These flows change shared state step by step; run them once, on desktop.
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "desktop only");

test("admin: two-step sign-in, invite a person, they join; last admin is protected", async ({ page, browser }) => {
  const company = await createCompany();

  // Admins must set up two-step sign-in before anything else.
  await signIn(page, company.adminEmail);
  await expect(page).toHaveURL(/\/mfa/);
  await page.goto("/settings/users");
  await expect(page).toHaveURL(/\/mfa/);
  await enrollMfa(page);
  await expect(page.getByRole("heading", { name: "Welcome, Ada" })).toBeVisible();

  // Invite.
  await page.goto("/settings/users");
  const newEmail = `${uniq("new")}@e2e.local`;
  await page.getByLabel("Email").fill(newEmail);
  await page.getByLabel("Role", { exact: true }).selectOption("manager");
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText(`Invitation sent to ${newEmail}`)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: newEmail }).filter({ hasText: "Withdraw" })).toBeVisible();

  // The invitee accepts from the emailed link, in a separate browser.
  const invitePath = await linkFromEmail(newEmail, "/invite/");
  const invitee = await browser.newContext();
  const ip = await invitee.newPage();
  await ip.goto(invitePath);
  await expect(ip.getByRole("heading", { name: `Join ${company.name}` })).toBeVisible();
  await ip.getByLabel("Full name").fill("Nina New");
  await ip.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await ip.getByLabel("Confirm password").fill(PASSWORD);
  await ip.getByRole("button", { name: "Create account and join" }).click();
  await expect(ip.getByRole("heading", { name: "Welcome, Nina" })).toBeVisible();
  await expect(ip.getByText(`${company.name} · Manager`)).toBeVisible();

  // The link works once.
  await ip.goto(invitePath);
  await expect(ip.getByRole("heading", { name: "Invitation not available" })).toBeVisible();
  await invitee.close();

  // The admin is told, and sees the new person.
  await page.goto("/notifications");
  await expect(page.getByText(`${newEmail} accepted your invitation`)).toBeVisible();
  await page.goto("/settings/users");
  await expect(page.getByRole("cell", { name: /Nina New/ })).toBeVisible();

  // The only admin cannot deactivate themselves.
  const me = page.getByRole("row").filter({ hasText: "(you)" });
  await me.getByRole("button", { name: "Deactivate" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByText("A company must keep at least one active admin")).toBeVisible();

  // Every change above is in the audit log.
  await page.goto("/settings/audit");
  await expect(page.getByRole("cell", { name: "invitations.insert" }).first()).toBeVisible();
  await expect(page.getByRole("cell", { name: "memberships.insert" }).first()).toBeVisible();
});

test("platform admin: create a company, invite its first admin, suspend it", async ({ page, browser }) => {
  const email = `${uniq("super")}@e2e.local`;
  const userId = await createUser(email, "Sid Super");
  await admin().from("platform_admins").insert({ user_id: userId });
  const existing = await createCompany();

  await signIn(page, email);
  await enrollMfa(page);
  await expect(page).toHaveURL(/\/platform$/);
  await expect(page.getByRole("heading", { name: "Companies" })).toBeVisible();

  // Create with a first admin.
  const name = `Platform ${uniq("co")}`;
  const firstAdmin = `${uniq("first")}@e2e.local`;
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("First admin's email (optional)").fill(firstAdmin);
  await page.getByRole("button", { name: "Create company" }).click();
  await expect(page.getByText(`Company created; invitation sent to ${firstAdmin}`)).toBeVisible();
  expect(await linkFromEmail(firstAdmin, "/invite/")).toMatch(/^\/invite\//);

  // Without a grant there is no support view and no company data.
  // (The list is paginated and the test database keeps companies from earlier runs: search.)
  await page.getByLabel("Search companies").fill(existing.name);
  const row = page.getByRole("row").filter({ hasText: existing.name });
  await expect(row.getByRole("cell", { name: "2", exact: true }).first()).toBeVisible(); // user count
  await expect(row.getByRole("button", { name: "Support view" })).toHaveCount(0);

  // Suspend the existing company; its member loses access.
  await row.getByRole("button", { name: "Suspend" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByText("Company suspended")).toBeVisible();

  const memberCtx = await browser.newContext();
  const mp = await memberCtx.newPage();
  await signIn(mp, existing.memberEmail);
  await expect(mp.getByRole("heading", { name: "No active company" })).toBeVisible();
  await expect(mp.getByText(`${existing.name} is suspended`)).toBeVisible();
  await memberCtx.close();

  await page.goto("/platform/audit");
  await expect(page.getByRole("cell", { name: "companies.insert" }).first()).toBeVisible();
  await expect(page.getByRole("cell", { name: "companies.update" }).first()).toBeVisible();
});

test("support access: granted by a company admin, read-only, logged", async ({ page, browser }) => {
  const company = await createCompany();

  // Company admin grants 2 hours.
  await signIn(page, company.adminEmail);
  await enrollMfa(page);
  await page.goto("/settings/company");
  await page.getByLabel("Reason").fill("Help us check our setup");
  await page.getByLabel("Hours").fill("2");
  await page.getByRole("button", { name: "Grant support access" }).click();
  await expect(page.getByText("Support access granted")).toBeVisible();

  // Platform admin opens the company read-only.
  const email = `${uniq("support")}@e2e.local`;
  const userId = await createUser(email, "Sue Support");
  await admin().from("platform_admins").insert({ user_id: userId });
  const ctx = await browser.newContext();
  const sp = await ctx.newPage();
  await signIn(sp, email);
  await enrollMfa(sp);
  await sp.getByLabel("Search companies").fill(company.name);
  const row = sp.getByRole("row").filter({ hasText: company.name });
  await row.getByRole("button", { name: "Support view" }).click();
  await expect(sp.getByText(/Read-only support view of/)).toBeVisible();
  await sp.goto("/settings/users");
  await expect(sp.getByRole("cell", { name: /Max Member/ })).toBeVisible();
  await expect(sp.getByRole("button", { name: "Send invitation" })).toHaveCount(0);
  await expect(sp.getByRole("button", { name: "Deactivate" })).toHaveCount(0);
  await sp.goto("/settings/audit");
  await expect(sp).toHaveURL(/\/$/); // the audit log is not part of support access
  await ctx.close();

  // The admin sees the visit, then revokes.
  await page.goto("/settings/audit");
  await expect(page.getByRole("cell", { name: "support.viewed" })).toBeVisible();
  await page.goto("/settings/company");
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("Support access revoked")).toBeVisible();
});

test("password reset through the emailed link", async ({ page }) => {
  const company = await createCompany();
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(company.memberEmail);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/If an account exists for that email/)).toBeVisible();

  await page.goto(await urlFromEmail(company.memberEmail, "/auth/v1/verify"));
  await expect(page).toHaveURL(/\/reset-password/);
  const newPassword = "Changed-Passw0rd";
  await page.getByLabel("New password").fill(newPassword);
  await page.getByLabel("Confirm password").fill(newPassword);
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("heading", { name: "Welcome, Max" })).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, company.memberEmail, newPassword);
  await expect(page.getByRole("heading", { name: "Welcome, Max" })).toBeVisible();
});
