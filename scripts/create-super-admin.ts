/**
 * Create (or promote) a platform super admin. Never done through the UI.
 *
 *   pnpm admin:create-super-admin --email you@example.com --name "Your Name"
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_APP_URL from the
 * environment (.env.local locally; export the staging values to run it against staging).
 * Prints a one-time link to set the password. Two-step sign-in is set up at first sign-in.
 */
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";

import { createClient } from "@supabase/supabase-js";

const { values } = parseArgs({
  options: { email: { type: "string" }, name: { type: "string" } },
});

const email = values.email?.trim().toLowerCase();
const name = values.name?.trim() ?? "";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

function die(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) die('Pass --email you@example.com (and --name "Full Name").');
if (!url || !serviceKey) die("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");

const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

async function main() {
  const { data: existing, error: lookupError } = await admin
    .from("profiles")
    .select("id")
    .eq("email", email!)
    .maybeSingle();
  if (lookupError) die(lookupError.message);

  let userId = existing?.id;
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email: email!,
      email_confirm: true,
      // Random and never shown: the user sets their own password from the link below.
      password: `${randomBytes(24).toString("base64url")}aA1`,
      user_metadata: { full_name: name },
    });
    if (error || !data.user) die(error?.message ?? "Could not create the user.");
    userId = data.user.id;
    console.log(`✔ Created user ${email}`);
  } else {
    console.log(`• User ${email} already exists`);
  }

  const { error: promoteError } = await admin
    .from("platform_admins")
    .upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
  if (promoteError) die(promoteError.message);
  console.log("✔ Platform super admin");

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "recovery", email: email! });
  if (linkError || !link.properties?.hashed_token) die(linkError?.message ?? "Could not create a password link.");
  const setPassword = new URL("/auth/callback", appUrl);
  setPassword.searchParams.set("token_hash", link.properties.hashed_token);
  setPassword.searchParams.set("type", "recovery");
  setPassword.searchParams.set("next", "/reset-password");
  console.log(`\nSet the password (one-time link):\n${setPassword.toString()}\n`);
}

main().catch((e) => die(e instanceof Error ? e.message : String(e)));
