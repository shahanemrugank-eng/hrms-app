"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Field, FormError, SubmitButton, useActionToast, useFormAction } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { acknowledgeAsset, cancelAssetRequest, requestAsset, respondToRecovery } from "@/features/assets/actions";
import type { ActionResult } from "@/lib/action";

function useRun() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult<unknown>>, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.message ?? "Done");
        after?.();
      } else toast.error(res.error);
    });
  return [pending, run] as const;
}

export function AcknowledgeButton({ companyId, assignmentId }: { companyId: string; assignmentId: string }) {
  const [pending, run] = useRun();
  return (
    <Button size="sm" disabled={pending} onClick={() => run(() => acknowledgeAsset(companyId, assignmentId))}>
      I have received it
    </Button>
  );
}

export function CancelRequestButton({ companyId, requestId }: { companyId: string; requestId: string }) {
  const [pending, run] = useRun();
  return (
    <Button
      size="sm"
      variant="ghost"
      className="ml-auto"
      disabled={pending}
      onClick={() => run(() => cancelAssetRequest(companyId, requestId))}
    >
      Cancel
    </Button>
  );
}

export function RecoveryResponse({ companyId, recoveryId }: { companyId: string; recoveryId: string }) {
  const [text, setText] = useState("");
  const [pending, run] = useRun();
  return (
    <div className="grid gap-2">
      <Field
        label="Your response"
        htmlFor={`resp-${recoveryId}`}
        hint="Explain what happened. HR reads this before deciding."
      >
        <Textarea id={`resp-${recoveryId}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />
      </Field>
      <div>
        <Button
          disabled={pending || text.trim().length < 3}
          onClick={() => run(() => respondToRecovery(companyId, recoveryId, text))}
        >
          Send response
        </Button>
      </div>
    </div>
  );
}

export function RequestForm({
  companyId,
  categories,
}: {
  companyId: string;
  categories: { id: string; name: string }[];
}) {
  const [state, onSubmit, pending] = useFormAction<ActionResult>(requestAsset);
  useActionToast(state?.ok ? state : null);
  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={onSubmit} className="grid gap-4" key={state?.ok ? "sent" : "form"}>
          <input type="hidden" name="companyId" value={companyId} />
          <Field label="What do you need?" htmlFor="categoryId">
            <NativeSelect id="categoryId" name="categoryId" defaultValue="" required>
              <option value="" disabled>
                Choose…
              </option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Why" htmlFor="reason" hint="Your approver sees this.">
            <Textarea id="reason" name="reason" maxLength={500} required />
          </Field>
          <FormError state={state} />
          <div>
            <SubmitButton pending={pending}>Send request</SubmitButton>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
