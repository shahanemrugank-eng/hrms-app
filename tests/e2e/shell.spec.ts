import { expect, test } from "@playwright/test";

test("health check responds", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBe(true);
  expect(await res.json()).toMatchObject({ status: "ok" });
});

test("home page renders inside the app shell", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByRole("banner")).toBeVisible();
});

test("menu is a sidebar on desktop and a drawer on phones", async ({ page, isMobile }) => {
  await page.goto("/");
  const openMenu = page.getByRole("button", { name: "Open menu" });
  if (isMobile) {
    await expect(openMenu).toBeVisible();
    await openMenu.click();
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByRole("link", { name: "Home" })).toBeVisible();
    await drawer.getByRole("link", { name: "Home" }).click();
    await expect(drawer).toBeHidden();
  } else {
    await expect(openMenu).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home" })).toBeVisible();
  }
});

test("unknown pages show a friendly 404", async ({ page }) => {
  const res = await page.goto("/does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
