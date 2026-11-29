import { expect, test } from "@playwright/test";

import { addEmployees, admin, createCompany, enrollMfa, signIn, uniq } from "./helpers";

test.describe.configure({ mode: "serial", timeout: 90_000 });
test.skip(({ isMobile }) => isMobile, "desktop only");

/** The last weekday before today in India, as ISO and DD/MM/YYYY, and its label in lists. */
function lastWeekday() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  do d.setUTCDate(d.getUTCDate() - 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  const iso = d.toISOString().slice(0, 10);
  const label = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
  return { iso, ddmm: `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`, label };
}

async function attendanceCompany({ enabled }: { enabled: boolean }) {
  const co = await createCompany();
  const ids = await addEmployees(co.id, [
    { userId: co.adminId, code: "A1" },
    { userId: co.memberId, code: "M1", managerCode: "A1" },
  ]);
  if (enabled) {
    await admin().from("attendance_settings").update({ attendance_mode: "punches" }).eq("company_id", co.id);
  }
  return { ...co, memberEmployeeId: ids.get("M1")! };
}

test("import a file twice, map an unknown pin later, and the member sees the day", async ({ page, browser }) => {
  const co = await attendanceCompany({ enabled: false });
  const day = lastWeekday();
  const csv = Buffer.from(
    `Emp Code,Name,Punch Time,Status\n501,Max,${day.ddmm} 09:00,0\n501,Max,${day.ddmm} 18:00,1\n`,
  );

  await signIn(page, co.adminEmail);
  await enrollMfa(page);
  await expect(page.getByRole("link", { name: "Attendance", exact: true })).toHaveCount(0); // off by default
  await page.goto("/settings/attendance");
  await page.getByLabel("Attendance", { exact: true }).selectOption("punches");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Attendance settings saved")).toBeVisible();

  await page.goto("/attendance/import");
  await page.getByLabel("Name").fill("Gate export");
  await page.getByLabel("Pin column").fill("Emp Code");
  await page.getByLabel("Date-time column").fill("Punch Time");
  await page.getByLabel("Direction column (optional)").fill("Status");
  await page.getByRole("button", { name: "Save template" }).click();
  await expect(page.getByText("Template saved")).toBeVisible();
  await page.reload();

  const file = { name: "gate.csv", mimeType: "text/csv", buffer: csv };
  await page.getByLabel("File").setInputFiles(file);
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByTestId("summary-added")).toHaveText("2");
  await expect(page.getByTestId("import-summary").getByRole("link", { name: /501/ })).toBeVisible(); // unknown pin
  await page.getByRole("button", { name: "Import 2 new punches" }).click();
  await expect(page.getByText("Imported 2 new punches")).toBeVisible();

  // The same file again adds nothing.
  await page.getByLabel("File").setInputFiles(file);
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByText("This file was imported before")).toBeVisible();
  await expect(page.getByTestId("summary-duplicate")).toHaveText("2");
  await expect(page.getByRole("button", { name: "Import 0 new punches" })).toBeDisabled();

  // Map the pin from the unknown-pins list.
  await page.getByTestId("import-summary").getByRole("link", { name: /501/ }).click();
  await expect(page.getByLabel("Pin", { exact: true })).toHaveValue("501");
  await page.getByLabel("Person").selectOption({ label: "Max Member (M1)" });
  await page.getByRole("button", { name: "Map pin" }).click();
  await expect(page.getByText("Pin 501 mapped; their days were recalculated")).toBeVisible();

  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await signIn(mp, co.memberEmail);
  await mp.getByRole("link", { name: "Attendance", exact: true }).click();
  const row = mp.getByRole("row").filter({ hasText: day.label });
  await expect(row).toContainText("Present");
  await expect(row).toContainText("09:00");
  await expect(row).toContainText("18:00");
  await ctx.close();
});

test("a registered device sends punches; unknown serials and wrong secrets are refused", async ({ page, request }) => {
  const co = await attendanceCompany({ enabled: true });
  const day = lastWeekday();
  await admin()
    .from("device_user_map")
    .insert({ company_id: co.id, device_pin: "77", employee_id: co.memberEmployeeId });
  const serial = uniq("GATE").toUpperCase();

  await signIn(page, co.adminEmail);
  await enrollMfa(page);
  await page.goto("/attendance/devices");
  await page.getByRole("button", { name: "Register a device" }).click();
  await page.getByLabel("Name").fill("Front gate");
  await page.getByLabel("Serial number").fill(serial);
  await page.getByRole("button", { name: "Register", exact: true }).click();
  const secret = (await page.getByTestId("device-secret").textContent())!.trim();
  expect(secret).toMatch(/^hrd_/);

  const send = (s: string, key: string) =>
    request.post("/api/attendance/v1/punches", {
      headers: { "X-Device-Serial": s, Authorization: `Bearer ${key}` },
      data: {
        punches: [
          { pin: "77", time: `${day.iso}T09:30:00`, direction: "in", fingerprint: "AAEC" },
          { pin: "77", time: `${day.iso}T18:45:00`, direction: "out" },
        ],
      },
    });
  const first = await send(serial, secret);
  expect(first.status()).toBe(200);
  expect(await first.json()).toMatchObject({ ok: true, added: 2, duplicate: 0 });
  const again = await send(serial, secret);
  expect(await again.json()).toMatchObject({ added: 0, duplicate: 2 }); // a resend is stored once
  expect((await send(serial, "hrd_wrong")).status()).toBe(401);
  expect((await send("NOT-REGISTERED", secret)).status()).toBe(401);

  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText(/last seen/)).toBeVisible();
  await page.goto(`/attendance/team?date=${day.iso}`);
  const row = page.getByRole("row").filter({ hasText: "Max Member" });
  await expect(row).toContainText("Present");
  await expect(row).toContainText("09:30");
});

test("a missed punch is requested and added; a no-punch day is reviewed and is not an absence", async ({
  page,
  browser,
}) => {
  const co = await attendanceCompany({ enabled: true });
  const day = lastWeekday();
  const db = admin();
  await db.from("device_user_map").insert({ company_id: co.id, device_pin: "88", employee_id: co.memberEmployeeId });
  await db.from("import_templates").insert({
    company_id: co.id,
    name: "Simple",
    file_type: "csv",
    column_mapping: { layout: "day", pin: "Code", date: "Date", in: "In", out: "Out" },
    date_format: "DD/MM/YYYY",
  });

  // The admin imports a day with only an in punch for the member.
  await signIn(page, co.adminEmail);
  await enrollMfa(page);
  await page.goto("/attendance/import");
  await page.getByLabel("File").setInputFiles({
    name: "day.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(`Code,Date,In,Out\n88,${day.ddmm},09:15,\n`),
  });
  await page.getByRole("button", { name: "Preview" }).click();
  await page.getByRole("button", { name: "Import 1 new punch" }).click();
  await expect(page.getByText("Imported 1 new punch")).toBeVisible();

  // The member asks for the missing out punch.
  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await signIn(mp, co.memberEmail);
  await mp.goto("/attendance");
  await expect(mp.getByRole("row").filter({ hasText: day.label })).toContainText("Missing punch");
  await mp.getByLabel("Date", { exact: true }).fill(day.iso);
  await mp.getByLabel("Time", { exact: true }).fill("18:20");
  await mp.getByLabel("Reason").fill("Forgot to punch out at the gate");
  await mp.getByRole("button", { name: "Ask an admin to add it" }).click();
  await expect(mp.getByText("Request sent to your admin")).toBeVisible();

  // The admin adds it; the admin's own day without punches is reviewed, not turned into an absence.
  await page.goto("/attendance/exceptions");
  await page.getByRole("button", { name: "Recalculate last 31 days" }).click();
  await expect(page.getByText("Attendance recalculated")).toBeVisible();
  await page
    .getByRole("listitem")
    .filter({ hasText: "Forgot to punch out at the gate" })
    .getByRole("button", { name: "Add punch" })
    .click();
  await expect(page.getByText("Punch added")).toBeVisible();

  const adminDay = page.getByTestId("exception-row").filter({ hasText: "Ada Admin" }).filter({ hasText: day.label });
  await expect(adminDay).toContainText("No punch");
  await adminDay.getByRole("button", { name: "Review…" }).click();
  await adminDay.getByLabel("Note").fill("At a client site all day");
  await adminDay.getByRole("button", { name: "Mark reviewed" }).click();
  await expect(page.getByText("Reviewed", { exact: true })).toBeVisible();
  const { count } = await db.from("absences").select("id", { count: "exact", head: true }).eq("company_id", co.id);
  expect(count).toBe(0);

  await mp.reload();
  await expect(mp.getByRole("row").filter({ hasText: day.label })).toContainText("Present");
  await ctx.close();
});
