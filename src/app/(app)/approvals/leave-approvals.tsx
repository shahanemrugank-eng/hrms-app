"use client";

import { ApprovalsInbox, type ApprovalItem } from "@/components/shared/approvals-inbox";
import { EmptyState } from "@/components/shared/states";
import { decideAssetRequest } from "@/features/assets/actions";
import { decideTravel } from "@/features/expenses/actions";
import { decideLeave } from "@/features/leave/actions";
import { decideCorrection, decideTimesheet } from "@/features/time/actions";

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

/** Timesheets ("sheet:<id>") and correction requests ("corr:<id>") in one list. */
export function TimeApprovals({
  companyId,
  items,
  readOnly,
}: {
  companyId: string;
  items: ApprovalItem[];
  readOnly: boolean;
}) {
  if (readOnly) return <EmptyState title="Approvals are not available in support view" />;
  return (
    <ApprovalsInbox
      items={items}
      decide={(id, approve, note) => {
        const [kind, rawId] = id.split(":") as [string, string];
        return kind === "sheet"
          ? decideTimesheet(companyId, rawId, approve, note)
          : decideCorrection(companyId, rawId, approve, note);
      }}
    />
  );
}

export function TripApprovals({
  companyId,
  items,
  readOnly,
}: {
  companyId: string;
  items: ApprovalItem[];
  readOnly: boolean;
}) {
  if (readOnly) return <EmptyState title="Approvals are not available in support view" />;
  return <ApprovalsInbox items={items} decide={(id, approve, note) => decideTravel(companyId, id, approve, note)} />;
}

export function AssetApprovals({
  companyId,
  items,
  readOnly,
}: {
  companyId: string;
  items: ApprovalItem[];
  readOnly: boolean;
}) {
  if (readOnly) return <EmptyState title="Approvals are not available in support view" />;
  return (
    <ApprovalsInbox items={items} decide={(id, approve, note) => decideAssetRequest(companyId, id, approve, note)} />
  );
}
