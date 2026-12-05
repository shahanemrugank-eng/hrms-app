"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/action";

/**
 * A generic approvals inbox. Each module turns its pending requests into ApprovalItems and passes a
 * decide function; the inbox handles notes, buttons, and feedback. (Leave today; time and expenses later.)
 */
export interface ApprovalItem {
  id: string;
  kind: string; // e.g. "Leave"
  requester: string;
  summary: string; // e.g. "CL · 2 Mar – 6 Mar 2026 · 4 days"
  detail?: string | null; // reason
  context?: string | null; // e.g. "Balance after: 8"
  submitted: string;
}

export function ApprovalsInbox({
  items,
  decide,
}: {
  items: ApprovalItem[];
  decide: (id: string, approve: boolean, note: string) => Promise<ActionResult>;
}) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  if (!items.length) return <EmptyState title="Nothing waiting for you" description="New requests appear here." />;

  return (
    <ul className="grid gap-3">
      {items.map((item) => (
        <li key={item.id} className="rounded-md border p-4" aria-label={`${item.kind} request from ${item.requester}`}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{item.kind}</Badge>
            <span className="font-medium">{item.requester}</span>
            <span className="ml-auto text-xs text-muted-foreground">{item.submitted}</span>
          </div>
          <p className="mt-2 text-sm">{item.summary}</p>
          {item.detail ? (
            <p className="mt-1 text-sm whitespace-pre-wrap text-muted-foreground">“{item.detail}”</p>
          ) : null}
          {item.context ? <p className="mt-1 text-xs text-muted-foreground">{item.context}</p> : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Input
              aria-label="Note (optional)"
              placeholder="Note (optional)"
              className="h-8 max-w-sm"
              value={notes[item.id] ?? ""}
              onChange={(e) => setNotes((n) => ({ ...n, [item.id]: e.target.value }))}
            />
            {[true, false].map((approve) => (
              <Button
                key={String(approve)}
                size="sm"
                variant={approve ? "default" : "outline"}
                disabled={busy === item.id}
                onClick={() => {
                  setBusy(item.id);
                  start(async () => {
                    const res = await decide(item.id, approve, notes[item.id] ?? "");
                    setBusy(null);
                    if (res.ok) toast.success(res.message ?? "Done");
                    else toast.error(res.error);
                  });
                }}
              >
                {approve ? "Approve" : "Decline"}
              </Button>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
