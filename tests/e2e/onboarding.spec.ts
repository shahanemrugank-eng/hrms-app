import { expect, test } from "@playwright/test";

import { admin, createCompany, createUser, enrollMfa, signIn, uniq } from "./helpers";

test.describe.configure({ mode: "serial", timeout: 120_000 });
test.skip(({ isMobile }) => isMobile, "desktop only");

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const plusDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

test("a joiner sees only the welcome checklist before joining; HR verifies what they submit", async ({
  page,
  browser,
}) => {
  const db = admin();
  const co = await createCompany();
  const email = `${uniq("joiner")}@e2e.local`;
  const userId = await createUser(email, "Jaya Joiner");
  const { data: m } = await db
    .from("memberships")
    .insert({ company_id: co.id, user_id: userId, role: "member", status: "invited" })
    .select("id")
    .single();
  const { data: emp, error } = await db
    .from("employees")
    .insert({ company_id: co.id, membership_id: m!.id, code: "J1", work_state: "MH", join_date: plusDays(today(), 5) })
    .select("id")
    .single();
  if (error) throw error;
  // Accepting the invitation before the join date makes the membership "pre-joining".
  await db.from("memberships").update({ status: "active" }).eq("id", m!.id);
  const { data: after } = await db.from("memberships").select("status").eq("id", m!.id).single();
  expect(after!.status).toBe("pre_joining");

  // The joiner: welcome page only.
  await signIn(page, email);
  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.getByRole("heading", { name: /Welcome to/ })).toBeVisible();
  await page.goto("/leave");
  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.getByRole("navigation").getByRole("link", { name: "Leave" })).toHaveCount(0);

  const pan = page.getByTestId("task-PAN card");
  await pan.getByLabel("PAN").fill("ABCDE1234F");
  await pan.getByRole("button", { name: "Save for review" }).click();
  await expect(pan.getByText("Details saved. Now upload the file below.")).toBeVisible();
  await pan.getByLabel(/^File/).setInputFiles({
    name: "pan.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"),
  });
  await pan.getByRole("button", { name: "Upload" }).click();
  await expect(pan.getByText("With HR for review")).toBeVisible();

  // An Aadhaar number typed into free text is refused.
  const personal = page.getByTestId("task-Personal details");
  await personal.getByLabel("Date of birth").fill("1996-04-12");
  await personal.getByLabel("Current address").fill("Flat 4, 1234 5678 9012, Pune");
  await personal.getByLabel("My permanent address is the same").check();
  await personal.getByRole("button", { name: "Save for review" }).click();
  await expect(personal.getByRole("alert")).toContainText("Aadhaar");

  // HR: the board, the case, verify the PAN.
  const hr = await browser.newPage();
  await signIn(hr, co.adminEmail);
  await enrollMfa(hr);
  await hr.goto("/onboarding");
  await hr.getByRole("table").getByRole("link", { name: "Jaya Joiner" }).click();
  const row = hr.getByRole("row", { name: /PAN card/ });
  await row.getByRole("button", { name: "Verify" }).click();
  await expect(row.getByText("verified", { exact: false })).toBeVisible();

  const { data: priv } = await db.from("employee_private").select("pan_last4").eq("employee_id", emp!.id).single();
  expect(priv!.pan_last4).toBe("234F");
});
