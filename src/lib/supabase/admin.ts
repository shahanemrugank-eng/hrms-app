import "server-only";

import { createClient } from "@supabase/supabase-js";

import { serverEnv } from "@/lib/env/server";

/**
 * Service-role client. BYPASSES row-level security.
 * Use only in trusted server code (scripts, background jobs, invitation flows),
 * never with input that has not been authorised first.
 */
export function createAdminClient() {
  return createClient(serverEnv.NEXT_PUBLIC_SUPABASE_URL, serverEnv.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
