import "server-only";

import { appUrl, sendEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

export interface Notification {
  companyId: string | null;
  userIds: string[];
  /** Dotted type, e.g. "membership.role_changed". */
  type: string;
  /** Shown in the app only. Keep it short. */
  title: string;
  /** Path inside the app, e.g. "/settings/users". */
  link?: string;
  /** Also send an email with a link (default true). */
  email?: boolean;
}

/**
 * In-app notification plus an optional email. The email never contains the title or any details,
 * only a link, so nothing sensitive leaves the app.
 *
 * Call only AFTER the caller has been authorised: this writes with the service role.
 * Failures are logged, never thrown, so a notification problem cannot undo the real change.
 */
export async function notify(n: Notification): Promise<void> {
  const userIds = [...new Set(n.userIds)];
  if (userIds.length === 0) return;
  const admin = createAdminClient();
  try {
    const { error } = await admin.from("notifications").insert(
      userIds.map((user_id) => ({
        company_id: n.companyId,
        user_id,
        type: n.type,
        title: n.title,
        link: n.link ?? null,
      })),
    );
    if (error) throw error;

    if (n.email === false) return;
    const { data: people, error: peopleError } = await admin.from("profiles").select("email").in("id", userIds);
    if (peopleError) throw peopleError;
    const link = appUrl(n.link ?? "/notifications");
    await Promise.all(
      (people ?? []).map((p) =>
        sendEmail({
          to: p.email,
          subject: "You have a new notification in HRMS",
          text: `You have a new notification in HRMS.\n\nOpen it here: ${link}\n`,
        }),
      ),
    );
  } catch (error) {
    console.error("[notify] failed", error);
  }
}
