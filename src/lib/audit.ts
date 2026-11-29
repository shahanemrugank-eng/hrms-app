import "server-only";

import type { Json } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

/**
 * Audit log
 *
 * Data changes are audited by database triggers (private.audit_row), so the log entry is written
 * in the same transaction as the change and cannot be skipped. Attach the trigger to every new
 * table; list sensitive columns as trigger arguments to mask them:
 *
 *   create trigger audit after insert or update on public.employee_private
 *     for each row execute function private.audit_row('pan', 'bank_account');
 *
 * SQL functions that need a custom entry call private.audit(...) inside the same function.
 *
 * Use this `audit()` only for events that change no row, e.g. "support.viewed" or "auth.signed_in".
 * It runs as the signed-in user; the database checks they belong to the company.
 */
export async function audit(event: {
  companyId: string | null;
  action: `${string}.${string}`;
  entity: string;
  entityId?: string | null;
  details?: Json;
}): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_audit_event", {
    p_company_id: event.companyId as string,
    p_action: event.action,
    p_entity: event.entity,
    p_entity_id: event.entityId ?? undefined,
    p_details: event.details ?? undefined,
  });
  if (error) throw error;
}
