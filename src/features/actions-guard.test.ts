/**
 * Hardening: every exported server action checks who is calling before it does anything. The database enforces
 * access too (row-level security), but an action that skips its check is a mistake waiting to happen; this test
 * makes adding one fail CI. Public actions are listed below with the reason they are public.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const FEATURES = join(__dirname);

// Calls that establish who the caller is and what they may do.
const CHECKS = [
  /requireCapability\(/,
  /requirePlatformAdmin\(/,
  /requireSession\(/,
  /getSession\(\)/,
  /\bmember\(/, // time, work: own-membership check
  /memberClient\(/, // leave: own-membership check
  /saveRows\(/, // people: calls requireCapability first
  /signedInAal2\(/, // payroll rules: signed in + two-step; the database checks the role
  /parseUpload\(/, // attendance import: calls requireCapability
  /guardedRpc\(/, // exit: calls requireCapability first
  /auth\.getUser\(\)/,
];

// Exempt, each protected another way.
const PUBLIC: Record<string, string> = {
  "notifications/markNotificationsRead": "updates only the caller's own rows (RLS: user_id = auth.uid())",
  "people/documentLink": "access decided by reading the row as the user (RLS) before a link is signed",
  "work/attachmentLink": "access decided by reading the row as the user (RLS) before a link is signed",
  "platform/exitSupportView": "only deletes the caller's own company cookie",
  "auth/signIn": "sign-in; rate-limited per account and address",
  "auth/signOut": "ends the caller's own session",
  "auth/requestPasswordReset": "same answer whether or not the account exists; rate-limited",
  "invitations/acceptInvitation": "needs the invitation token; rate-limited per address",
  "invitations/createAccountAndAccept": "needs the invitation token; rate-limited per address",
};

function actions() {
  const found: { name: string; body: string }[] = [];
  for (const dir of readdirSync(FEATURES, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    let src: string;
    try {
      src = readFileSync(join(FEATURES, dir.name, "actions.ts"), "utf8");
    } catch {
      continue;
    }
    if (!src.trimStart().startsWith('"use server"')) continue;
    const parts = src.split(/\nexport async function /).slice(1);
    for (const part of parts) {
      const name = part.slice(0, part.indexOf("("));
      found.push({ name: `${dir.name}/${name}`, body: part });
    }
  }
  return found;
}

describe("server actions", () => {
  const all = actions();

  it("finds the actions (sanity)", () => {
    expect(all.length).toBeGreaterThan(50);
  });

  it.each(all.map((a) => [a.name, a] as const))("%s checks the caller", (name, a) => {
    if (PUBLIC[name]) return;
    expect(
      CHECKS.some((c) => c.test(a.body)),
      `${name} has no access check`,
    ).toBe(true);
  });

  it("the public list has no stale entries", () => {
    for (const name of Object.keys(PUBLIC)) expect(all.map((a) => a.name)).toContain(name);
  });
});
