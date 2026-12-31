"use client";

import { useActionState, useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { DataTable } from "@/components/shared/data-table";
import { Field, FormError, SubmitButton, useActionToast } from "@/components/shared/form";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { changeRole, inviteUser, revokeInvitation, setMemberStatus } from "@/features/users/actions";
import type { ActionResult } from "@/lib/action";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/capabilities";
import { formatDate, toZonedDate } from "@/lib/dates";

export interface MemberRow {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: "invited" | "active" | "inactive" | "pre_joining";
  isMe: boolean;
}

function report(res: ActionResult) {
  if (res.ok) toast.success(res.message ?? "Saved");
  else toast.error(res.error);
}

export function InviteForm({ companyId }: { companyId: string }) {
  const [state, action] = useActionState(inviteUser, null);
  useActionToast(state?.ok ? state : null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Invite someone</CardTitle>
        <CardDescription>They get a single-use link that expires in 7 days.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
          <input type="hidden" name="companyId" value={companyId} />
          <Field label="Email" htmlFor="invite-email">
            <Input id="invite-email" name="email" type="email" required />
          </Field>
          <Field label="Role" htmlFor="invite-role">
            <NativeSelect id="invite-role" name="role" defaultValue="member">
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <SubmitButton pendingLabel="Sending…">Send invitation</SubmitButton>
          <div className="sm:col-span-3">
            <FormError state={state} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function RoleSelect({ companyId, row, disabled }: { companyId: string; row: MemberRow; disabled: boolean }) {
  const [pending, start] = useTransition();
  return (
    <NativeSelect
      aria-label={`Role for ${row.email}`}
      className="h-8 w-32"
      defaultValue={row.role}
      disabled={disabled || pending}
      onChange={(e) => {
        const select = e.currentTarget;
        const role = select.value as Role;
        start(async () => {
          const res = await changeRole(companyId, row.id, role);
          if (!res.ok) select.value = row.role;
          report(res);
        });
      }}
    >
      {ROLES.map((r) => (
        <option key={r} value={r}>
          {ROLE_LABELS[r]}
        </option>
      ))}
    </NativeSelect>
  );
}

export interface Replacement {
  employeeId: string;
  membershipId: string;
  label: string;
}

function StatusButton({
  companyId,
  row,
  replacements,
}: {
  companyId: string;
  row: MemberRow;
  replacements: Replacement[];
}) {
  const confirm = useConfirm();
  const [pending, start] = useTransition();
  const [needsReplacement, setNeedsReplacement] = useState(false);
  const [replacement, setReplacement] = useState("");
  const deactivate = row.status === "active" || row.status === "pre_joining";

  if (needsReplacement) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect
          aria-label="New manager for their reports"
          className="h-8 w-52"
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
        >
          <option value="">New manager for reports…</option>
          {replacements
            .filter((r) => r.membershipId !== row.id)
            .map((r) => (
              <option key={r.employeeId} value={r.employeeId}>
                {r.label}
              </option>
            ))}
        </NativeSelect>
        <Button
          size="sm"
          variant="destructive"
          disabled={!replacement || pending}
          onClick={() =>
            start(async () => {
              const res = await setMemberStatus(companyId, row.id, "inactive", replacement);
              report(res);
              if (res.ok) setNeedsReplacement(false);
            })
          }
        >
          Move reports and deactivate
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setNeedsReplacement(false)}>
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <Button
      size="sm"
      variant={deactivate ? "outline" : "secondary"}
      disabled={pending}
      onClick={async () => {
        if (
          deactivate &&
          !(await confirm({
            title: `Deactivate ${row.name !== "—" ? row.name : row.email}?`,
            description: "They will lose access to this company straight away. You can reactivate them later.",
            confirmLabel: "Deactivate",
            destructive: true,
          }))
        ) {
          return;
        }
        start(async () => {
          const res = await setMemberStatus(companyId, row.id, deactivate ? "inactive" : "active");
          if (!res.ok && res.code === "has_reports") {
            toast.info("This person manages others. Choose who they report to now.");
            setNeedsReplacement(true);
          } else report(res);
        });
      }}
    >
      {deactivate ? "Deactivate" : "Reactivate"}
    </Button>
  );
}

export function MembersTable({
  companyId,
  rows,
  readOnly,
  replacements,
}: {
  companyId: string;
  rows: MemberRow[];
  readOnly: boolean;
  replacements: Replacement[];
}) {
  const columns: ColumnDef<MemberRow, unknown>[] = [
    {
      accessorKey: "name",
      header: "Name",
      cell: ({ row }) => (
        <div className="grid">
          <span className="font-medium">
            {row.original.name}
            {row.original.isMe ? <span className="text-muted-foreground"> (you)</span> : null}
          </span>
          <span className="text-xs text-muted-foreground">{row.original.email}</span>
        </div>
      ),
    },
    {
      accessorKey: "role",
      header: "Role",
      cell: ({ row }) =>
        readOnly ? (
          ROLE_LABELS[row.original.role]
        ) : (
          <RoleSelect companyId={companyId} row={row.original} disabled={row.original.status !== "active"} />
        ),
    },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "",
      enableSorting: false,
      cell: ({ row }) =>
        readOnly ? null : <StatusButton companyId={companyId} row={row.original} replacements={replacements} />,
    },
  ];
  return <DataTable columns={columns} data={rows} searchPlaceholder="Search people" emptyTitle="No users yet" />;
}

export function InvitationsList({
  companyId,
  invitations,
  readOnly,
}: {
  companyId: string;
  invitations: { id: string; email: string; role: Role; expires_at: string }[];
  readOnly: boolean;
}) {
  const [pending, start] = useTransition();
  if (!invitations.length) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">Pending invitations</h2>
      <ul className="divide-y rounded-md border">
        {invitations.map((inv) => (
          <li key={inv.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium">{inv.email}</span>
            <span className="text-muted-foreground">{ROLE_LABELS[inv.role]}</span>
            <span className="text-muted-foreground">expires {formatDate(toZonedDate(new Date(inv.expires_at)))}</span>
            {readOnly ? null : (
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => start(async () => report(await revokeInvitation(companyId, inv.id)))}
              >
                Withdraw
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
