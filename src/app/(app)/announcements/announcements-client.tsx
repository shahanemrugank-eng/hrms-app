"use client";

import { useActionState, useTransition } from "react";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { Field, FormError, SubmitButton, useActionToast } from "@/components/shared/form";
import { EmptyState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createAnnouncement, deleteAnnouncement, setPublished } from "@/features/announcements/actions";
import { formatDateTime } from "@/lib/dates";

export function ComposeAnnouncement({ companyId }: { companyId: string }) {
  const [state, action] = useActionState(createAnnouncement, null);
  useActionToast(state?.ok ? state : null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>New announcement</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4">
          <input type="hidden" name="companyId" value={companyId} />
          <Field label="Title" htmlFor="a-title">
            <Input id="a-title" name="title" required maxLength={200} />
          </Field>
          <Field label="Message" htmlFor="a-body">
            <Textarea id="a-body" name="body" required rows={5} maxLength={10000} />
          </Field>
          <FormError state={state} />
          <div className="flex gap-2">
            <SubmitButton name="publish" value="now">
              Publish
            </SubmitButton>
            <SubmitButton name="publish" value="draft" variant="outline">
              Save draft
            </SubmitButton>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function AnnouncementList({
  companyId,
  items,
  canManage,
  timezone,
}: {
  companyId: string;
  items: { id: string; title: string; body: string; published_at: string | null; created_at: string }[];
  canManage: boolean;
  timezone: string;
}) {
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  const run = (p: Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const res = await p;
      if (res.ok) toast.success(res.message ?? "Saved");
      else toast.error(res.error);
    });
  if (!items.length) return <EmptyState title="No announcements yet" />;
  return (
    <ul className="grid gap-4">
      {items.map((a) => (
        <li key={a.id}>
          <article className="rounded-md border p-4">
            <header className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="flex-1 font-semibold">{a.title}</h2>
              {a.published_at ? (
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(new Date(a.published_at), timezone)}
                </span>
              ) : (
                <Badge variant="secondary">Draft</Badge>
              )}
            </header>
            {/* Plain text only: no HTML is ever rendered from announcements. */}
            <p className="text-sm whitespace-pre-wrap">{a.body}</p>
            {canManage ? (
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => run(setPublished(companyId, a.id, !a.published_at))}
                >
                  {a.published_at ? "Unpublish" : "Publish"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={async () => {
                    if (await confirm({ title: `Delete "${a.title}"?`, destructive: true, confirmLabel: "Delete" }))
                      run(deleteAnnouncement(companyId, a.id));
                  }}
                >
                  Delete
                </Button>
              </div>
            ) : null}
          </article>
        </li>
      ))}
    </ul>
  );
}
