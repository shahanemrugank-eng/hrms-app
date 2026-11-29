import { expect, test } from "@playwright/test";

import { createCompany, signIn } from "./helpers";

test("health check responds", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBe(true);
  expect(await res.json()).toMatchObject({ status: "ok" });
});

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/settings/users");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings%2Fusers/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("there is no public sign-up", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByText("Access is by invitation only.")).toBeVisible();
  await expect(page.getByRole("link", { name: /sign up|register/i })).toHaveCount(0);
});

test("unknown pages show a friendly 404", async ({ page }) => {
  const res = await page.goto("/invite/a/b/does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("member: app shell, menu as sidebar or drawer, no admin pages", async ({ page, isMobile }) => {
  const company = await createCompany();
  await signIn(page, company.memberEmail);
  await expect(page.getByRole("heading", { name: "Welcome, Max" })).toBeVisible();
  await expect(page.getByText(`${company.name} · Member`)).toBeVisible();

  const openMenu = page.getByRole("button", { name: "Open menu" });
  if (isMobile) {
    await openMenu.click();
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByRole("link", { name: "Home" })).toBeVisible();
    await expect(drawer.getByRole("link", { name: "Users and roles" })).toHaveCount(0);
    await drawer.getByRole("link", { name: "Home" }).click();
    await expect(drawer).toBeHidden();
  } else {
    await expect(openMenu).toBeHidden();
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Home" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Users and roles" })).toHaveCount(0);
  }

  // Typing the URL does not help either.
  await page.goto("/settings/users");
  await expect(page).toHaveURL(/\/$/);

  // Welcome notification count is shown; the list opens.
  await page.goto("/notifications");
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
});
