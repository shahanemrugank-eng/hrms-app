import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { requireSession } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { MarkAllRead, NotificationLink } from "./notification-actions";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  await requireSession("/notifications");
  const supabase = await createClient();
  const { data: items } = await supabase
    .from("notifications")
    .select("id, title, link, read_at, created_at, companies(name)")
    .order("created_at", { ascending: false })
    .limit(100);

  const unread = (items ?? []).some((n) => !n.read_at);

  return (
    <>
      <PageHeader title="Notifications" actions={unread ? <MarkAllRead /> : null} />
      {!items?.length ? (
        <EmptyState title="No notifications" description="You're all caught up." />
      ) : (
        <ul className="divide-y rounded-md border">
          {items.map((n) => (
            <li key={n.id} className="flex items-start gap-3 p-3">
              <span
                className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-primary"}`}
                aria-label={n.read_at ? undefined : "Unread"}
              />
              <div className="min-w-0 flex-1">
                <NotificationLink id={n.id} link={n.link} unread={!n.read_at}>
                  {n.title}
                </NotificationLink>
                <p className="text-xs text-muted-foreground">
                  {n.companies?.name ? `${n.companies.name} · ` : ""}
                  {formatDateTime(new Date(n.created_at))}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
