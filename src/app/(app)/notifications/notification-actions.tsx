"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { markNotificationsRead } from "@/features/notifications/actions";

export function MarkAllRead() {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" disabled={pending} onClick={() => start(() => void markNotificationsRead())}>
      Mark all as read
    </Button>
  );
}

export function NotificationLink({
  id,
  link,
  unread,
  children,
}: {
  id: string;
  link: string | null;
  unread: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  return (
    <button
      type="button"
      className={`text-left text-sm hover:underline ${unread ? "font-medium" : "text-muted-foreground"}`}
      onClick={() =>
        start(async () => {
          if (unread) await markNotificationsRead(id);
          if (link) router.push(link);
        })
      }
    >
      {children}
    </button>
  );
}
