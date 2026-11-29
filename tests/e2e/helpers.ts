import { createHmac, randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

export const PASSWORD = "E2ePassword123";
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

export function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("e2e needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export function uniq(prefix: string) {
  return `${prefix}-${randomUUID().slice(0, 8)}`;
}

export async function createUser(email: string, fullName = "Test User") {
  const { data, error } = await admin().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) throw error;
  return data.user.id;
}

/** A fresh company with an admin and a member, created directly with the service role. */
export async function createCompany() {
  const slug = uniq("e2e");
  const db = admin();
  const { data: company, error } = await db
    .from("companies")
    .insert({ name: `Co ${slug}`, slug })
    .select()
    .single();
  if (error) throw error;
  const adminEmail = `${slug}-admin@e2e.local`;
  const memberEmail = `${slug}-member@e2e.local`;
  const adminId = await createUser(adminEmail, "Ada Admin");
  const memberId = await createUser(memberEmail, "Max Member");
  const { error: mErr } = await db.from("memberships").insert([
    { company_id: company.id, user_id: adminId, role: "admin" },
    { company_id: company.id, user_id: memberId, role: "member" },
  ]);
  if (mErr) throw mErr;
  return { id: company.id as string, name: company.name as string, slug, adminEmail, memberEmail, adminId, memberId };
}

/** Employee records for existing members (service role: skips the invitation flow). */
export async function addEmployees(
  companyId: string,
  people: { userId: string; code: string; managerCode?: string; designation?: string }[],
) {
  const db = admin();
  const ids = new Map<string, string>();
  for (const p of people) {
    const { data: m } = await db
      .from("memberships")
      .select("id")
      .eq("company_id", companyId)
      .eq("user_id", p.userId)
      .single();
    const { data: e, error } = await db
      .from("employees")
      .insert({
        company_id: companyId,
        membership_id: m!.id,
        code: p.code,
        designation: p.designation ?? null,
        manager_id: p.managerCode ? ids.get(p.managerCode) : null,
        work_state: "MH",
        join_date: "2025-01-01",
      })
      .select("id")
      .single();
    if (error) throw error;
    ids.set(p.code, e.id);
  }
  return ids;
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/sign-in/);
}

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s) — what an authenticator app computes. */
export function totp(secretBase32: string, now = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secretBase32.replace(/=+$/, "").toUpperCase()) {
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  }
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

/** On /mfa for the first time: read the key, enter a code. */
export async function enrollMfa(page: Page) {
  await expect(page).toHaveURL(/\/mfa/);
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  // Avoid entering a code in the last seconds of its 30 s window.
  if (Date.now() % 30_000 > 25_000) await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 500);
  await page.getByLabel("Code").fill(totp(secret));
  await page.getByRole("button", { name: "Turn on two-step sign-in" }).click();
  await expect(page).not.toHaveURL(/\/mfa/);
  await expect(page.getByRole("main")).toBeVisible();
  return secret;
}

/** Wait for an email to arrive in Mailpit and return the path of the first link containing `pathPrefix`. */
export async function linkFromEmail(to: string, pathPrefix: string): Promise<string> {
  return new URL(await urlFromEmail(to, pathPrefix)).pathname;
}

/** Same, but the full URL (e.g. a Supabase auth link). */
export async function urlFromEmail(to: string, pathPrefix: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    if (res.ok) {
      const { messages } = (await res.json()) as { messages: { ID: string }[] };
      if (messages?.length) {
        const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0]!.ID}`)).json()) as {
          Text: string;
          HTML: string;
        };
        const body = `${msg.Text}\n${msg.HTML.replace(/&amp;/g, "&")}`;
        const match = body.match(new RegExp(`https?://[^\\s"'<>]*${pathPrefix}[^\\s"'<>]*`));
        if (match) return match[0];
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email with a ${pathPrefix} link reached ${to}`);
}
