"use client";

import { ApprovalsInbox, type ApprovalItem } from "@/components/shared/approvals-inbox";
import { EmptyState } from "@/components/shared/states";
import { decideLeave } from "@/features/leave/actions";

export function LeaveApprovals({
  companyId,
  items,
  readOnly,
}: {
  companyId: string;
  items: ApprovalItem[];
  readOnly: boolean;
}) {
  if (readOnly) return <EmptyState title="Approvals are not available in support view" />;
  return <ApprovalsInbox items={items} decide={(id, approve, note) => decideLeave(companyId, id, approve, note)} />;
}
