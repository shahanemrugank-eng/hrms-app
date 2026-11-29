import { expect, test } from "@playwright/test";

import { addEmployees, admin, createCompany, createUser, signIn, uniq } from "./helpers";

test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "desktop only");

/** Company with a manager (owner), a member on the project, and an outsider who is not on it. */
async function workCompany() {
  const company = await createCompany();
  const db = admin();
  const managerEmail = `${uniq("pm")}@e2e.local`;
  const outsiderEmail = `${uniq("out")}@e2e.local`;
  const managerId = await createUser(managerEmail, "Priya Manager");
  const outsiderId = await createUser(outsiderEmail, "Omar Outsider");
  await db.from("memberships").insert([
    { company_id: company.id, user_id: managerId, role: "manager" },
    { company_id: company.id, user_id: outsiderId, role: "member" },
  ]);
  await addEmployees(company.id, [
    { userId: company.adminId, code: "A1" },
    { userId: managerId, code: "P1", managerCode: "A1" },
    { userId: company.memberId, code: "M1", managerCode: "P1" },
    { userId: outsiderId, code: "O1", managerCode: "P1" },
  ]);
  return { ...company, managerEmail, outsiderEmail };
}

function inDays(n: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

test("manager plans, member works the task, outsiders see nothing", async ({ page, browser }) => {
  const co = await workCompany();

  // The manager creates a project, adds the member, and assigns a task.
  await signIn(page, co.managerEmail);
  await page.goto("/work");
  await page.getByRole("button", { name: "New project" }).click();
  await page.getByLabel("Name").fill("Launch site");
  await page.getByLabel("Code").fill("launch");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "Launch site" })).toBeVisible();
  const projectUrl = page.url();

  await page.getByLabel("Add a member").selectOption({ label: "Max Member" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Max Member" })).toBeVisible();

  await page.getByRole("button", { name: "New task" }).click();
  await page.getByLabel("Title").fill("Write the launch post");
  await page.getByLabel("Assignee").selectOption({ label: "Max Member" });
  await page.getByLabel("Due date").fill(inDays(-1));
  await page.getByLabel("Estimate (hours)").fill("3");
  await page.getByRole("button", { name: "Add task" }).click();
  const todo = page.getByRole("listitem", { name: "To do" });
  await expect(todo.getByRole("link", { name: /Write the launch post/ })).toContainText("Overdue");

  // The member finds it under My tasks (overdue), blocks it with a reason, comments, attaches a file.
  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await signIn(mp, co.memberEmail);
  await mp.goto("/work/my-tasks");
  await mp
    .getByRole("region", { name: "Overdue" })
    .getByRole("link", { name: /Write the launch post/ })
    .click();
  const panel = mp.getByRole("dialog");
  await expect(panel.getByRole("heading", { name: "Write the launch post" })).toBeVisible();
  await expect(panel.getByText("Edit task")).toHaveCount(0); // assignees cannot change dates or assignee
  await panel.getByLabel("Status").selectOption("blocked");
  await panel.getByRole("button", { name: "Update status" }).click();
  await expect(mp.getByText("Say what is blocking it")).toBeVisible();
  await panel.getByLabel("What is blocking it?").fill("Waiting for screenshots");
  await panel.getByRole("button", { name: "Update status" }).click();
  await expect(panel.getByText("Blocked: Waiting for screenshots")).toBeVisible();
  await panel.getByLabel("Add a comment").fill("Need the final screenshots first.");
  await panel.getByRole("button", { name: "Comment" }).click();
  await expect(panel.getByText("Need the final screenshots first.")).toBeVisible();
  await panel
    .getByLabel("Attach a file")
    .setInputFiles({ name: "draft.txt", mimeType: "text/plain", buffer: Buffer.from("Draft") });
  await panel.getByRole("button", { name: "Attach", exact: true }).click();
  await expect(panel.getByRole("button", { name: /draft\.txt/ })).toBeVisible();
  await ctx.close();

  // The manager is notified of the comment and sees the task as blocked.
  await page.goto("/notifications");
  await expect(page.getByText(/Max Member commented on: Write the launch post/)).toBeVisible();
  await page.goto(projectUrl);
  await expect(
    page.getByRole("listitem", { name: "Blocked" }).getByRole("link", { name: /Write the launch post/ }),
  ).toBeVisible();

  // Someone not on the project cannot open it, its tasks, or its files.
  const octx = await browser.newContext();
  const op = await octx.newPage();
  await signIn(op, co.outsiderEmail);
  const res = await op.goto(projectUrl);
  expect(res?.status()).toBe(404);
  await op.goto("/work");
  await expect(op.getByText("No projects yet")).toBeVisible();
  await octx.close();
});

test("a closed project offers no new tasks; team workload adds up estimates", async ({ page }) => {
  const co = await workCompany();
  await signIn(page, co.managerEmail);
  await page.goto("/work");
  await page.getByRole("button", { name: "New project" }).click();
  await page.getByLabel("Name").fill("Old project");
  await page.getByLabel("Code").fill("OLD");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "Old project" })).toBeVisible();
  await page.getByRole("button", { name: "New task" }).click();
  await page.getByLabel("Title").fill("Tidy up");
  await page.getByLabel("Assignee").selectOption({ label: "Priya Manager" });
  await page.getByLabel("Estimate (hours)").fill("2.5");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("link", { name: /Tidy up/ })).toBeVisible();

  await page.goto("/work/workload");
  await expect(page.getByRole("row").filter({ hasText: "Priya Manager" })).toContainText("2.5 h");

  await page.goBack();
  await page.getByText("Project settings").click();
  await page.getByLabel("Status").selectOption("closed");
  await page.getByRole("button", { name: "Save project" }).click();
  await expect(page.getByText("Project saved")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "New task" })).toHaveCount(0);
});
