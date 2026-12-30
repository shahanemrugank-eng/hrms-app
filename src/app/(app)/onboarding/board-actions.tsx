"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  cancelCase,
  completeCase,
  completeTask,
  issueLetter,
  reviewTask,
  sendInvitationNow,
  startOnboarding,
} from "@/features/onboarding/actions";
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

export function SendInvitationButton({ companyId, employeeId }: { companyId: string; employeeId: string }) {
  const [pending, run] = useRun();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() => run(() => sendInvitationNow(companyId, employeeId))}
    >
      Send invitation now
    </Button>
  );
}

export function StartOnboardingButton({ companyId, employeeId }: { companyId: string; employeeId: string }) {
  const [pending, run] = useRun();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        run(async () => {
          const res = await startOnboarding(companyId, employeeId);
          if (res.ok) router.push(`/onboarding/${res.data}`);
          return res;
        })
      }
    >
      Start onboarding
    </Button>
  );
}

/** Verify / send back / waive one task. A reason is required to send back or waive. */
export function ReviewControls({
  companyId,
  taskId,
  canVerify,
  isAadhaar,
}: {
  companyId: string;
  taskId: string;
  canVerify: boolean;
  isAadhaar: boolean;
}) {
  const [pending, run] = useRun();
  const [mode, setMode] = useState<"reject" | "waive" | null>(null);
  const [reason, setReason] = useState("");
  const [masked, setMasked] = useState(false);

  if (mode) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={mode === "reject" ? "What should they fix?" : "Why is it not needed?"}
          placeholder={mode === "reject" ? "What should they fix?" : "Why is it not needed?"}
          className="h-8 w-64"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
        />
        <Button
          size="sm"
          variant={mode === "reject" ? "destructive" : "default"}
          disabled={pending || reason.trim().length < 3}
          onClick={() =>
            run(
              () => reviewTask({ companyId, taskId, decision: mode, reason }),
              () => setMode(null),
            )
          }
        >
          {mode === "reject" ? "Send back" : "Waive"}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setMode(null)}>
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canVerify && isAadhaar ? (
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={masked} onChange={(e) => setMasked(e.target.checked)} /> First 8 digits are
          masked
        </label>
      ) : null}
      {canVerify ? (
        <Button
          size="sm"
          disabled={pending || (isAadhaar && !masked)}
          onClick={() => run(() => reviewTask({ companyId, taskId, decision: "verify", confirmMasked: masked }))}
        >
          Verify
        </Button>
      ) : null}
      {canVerify ? (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => setMode("reject")}>
          Send back
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => setMode("waive")}>
        Waive
      </Button>
    </div>
  );
}

export function CompleteTaskButton({ companyId, taskId }: { companyId: string; taskId: string }) {
  const [pending, run] = useRun();
  return (
    <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => completeTask(companyId, taskId))}>
      Mark done
    </Button>
  );
}

export function IssueLetterButton({
  companyId,
  employeeId,
  kind,
}: {
  companyId: string;
  employeeId: string;
  kind: "appointment" | "confirmation";
}) {
  const [pending, run] = useRun();
  const confirm = useConfirm();
  return (
    <Button
      size="sm"
      disabled={pending}
      onClick={async () => {
        const yes = await confirm({
          title: `Issue the ${kind} letter?`,
          description:
            "The letter is generated from your template with the person's current details, stored with their documents, and they are notified. Check the details first.",
          confirmLabel: "Issue letter",
        });
        if (yes) run(() => issueLetter(companyId, employeeId, kind));
      }}
    >
      {pending ? "Issuing…" : `Issue ${kind} letter`}
    </Button>
  );
}

export function CaseControls({
  companyId,
  caseId,
  canComplete,
}: {
  companyId: string;
  caseId: string;
  canComplete: boolean;
}) {
  const [pending, run] = useRun();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  if (cancelling) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Why is onboarding cancelled?"
          placeholder="Why? (e.g. offer withdrawn)"
          className="h-9 w-64"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <Button
          variant="destructive"
          disabled={pending || reason.trim().length < 3}
          onClick={() =>
            run(
              () => cancelCase(companyId, caseId, reason),
              () => setCancelling(false),
            )
          }
        >
          Cancel onboarding
        </Button>
        <Button variant="ghost" onClick={() => setCancelling(false)}>
          Keep it
        </Button>
      </div>
    );
  }
  return (
    <>
      <Button disabled={pending || !canComplete} onClick={() => run(() => completeCase(companyId, caseId))}>
        Complete onboarding
      </Button>
      <Button variant="outline" disabled={pending} onClick={() => setCancelling(true)}>
        Cancel…
      </Button>
    </>
  );
}
