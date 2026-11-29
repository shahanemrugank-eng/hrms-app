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
import { createCompany, inviteFirstAdmin, openSupportView, setCompanyStatus } from "@/features/platform/actions";
import { formatDateTime } from "@/lib/dates";

export interface CompanyRow {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended";
  activeUsers: number;
  activeAdmins: number;
  openInvitations: number;
  supportUntil: string | null;
}

const COMMON_ZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York", "UTC"];

export function CreateCompanyForm() {
  const [state, action] = useActionState(createCompany, null);
  useActionToast(state?.ok ? state : null);
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>New company</CardTitle>
        <CardDescription>Optionally invite its first admin now.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4 md:grid-cols-2">
          <Field label="Name" htmlFor="company-name">
            <Input
              id="company-name"
              name="name"
              required
              onChange={(e) => {
                if (!slugEdited)
                  setSlug(
                    e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, "-")
                      .replace(/^-+|-+$/g, "")
                      .slice(0, 50),
                  );
              }}
            />
          </Field>
          <Field
            label="Short name"
            htmlFor="company-slug"
            hint="Lower-case letters, digits and hyphens. Cannot change later."
          >
            <Input
              id="company-slug"
              name="slug"
              required
              value={slug}
              onChange={(e) => {
                setSlugEdited(true);
                setSlug(e.target.value);
              }}
            />
          </Field>
          <Field label="Time zone" htmlFor="company-tz">
            <NativeSelect id="company-tz" name="timezone" defaultValue="Asia/Kolkata">
              {COMMON_ZONES.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="First admin's email (optional)" htmlFor="company-admin">
            <Input id="company-admin" name="adminEmail" type="email" />
          </Field>
          <div className="grid gap-2 md:col-span-2">
            <FormError state={state} />
            <div>
              <SubmitButton pendingLabel="Creating…">Create company</SubmitButton>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function InviteAdmin({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(inviteFirstAdmin, null);
  useActionToast(state?.ok ? state : null);
  if (!open) {
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Invite admin
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="companyId" value={companyId} />
      <Input
        name="email"
        type="email"
        required
        placeholder="admin@company.com"
        aria-label="Admin email"
        className="h-8 w-56"
      />
      <SubmitButton size="sm" pendingLabel="Sending…">
        Send
      </SubmitButton>
      <FormError state={state} />
    </form>
  );
}

function RowActions({ row }: { row: CompanyRow }) {
  const confirm = useConfirm();
  const [pending, start] = useTransition();
  const suspend = row.status === "active";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {row.activeAdmins === 0 && row.status === "active" ? <InviteAdmin companyId={row.id} /> : null}
      {row.supportUntil ? (
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await openSupportView(row.id);
              if (res && !res.ok) toast.error(res.error);
            })
          }
        >
          Support view
        </Button>
      ) : null}
      <Button
        size="sm"
        variant={suspend ? "outline" : "secondary"}
        disabled={pending}
        onClick={async () => {
          if (
            suspend &&
            !(await confirm({
              title: `Suspend ${row.name}?`,
              description: "Its users will lose access to all of its data until you reactivate it.",
              confirmLabel: "Suspend",
              destructive: true,
            }))
          ) {
            return;
          }
          start(async () => {
            const res = await setCompanyStatus(row.id, suspend ? "suspended" : "active");
            if (res.ok) toast.success(res.message ?? "Saved");
            else toast.error(res.error);
          });
        }}
      >
        {suspend ? "Suspend" : "Reactivate"}
      </Button>
    </div>
  );
}

export function CompaniesTable({ rows }: { rows: CompanyRow[] }) {
  const columns: ColumnDef<CompanyRow, unknown>[] = [
    {
      accessorKey: "name",
      header: "Company",
      cell: ({ row }) => (
        <div className="grid">
          <span className="font-medium">{row.original.name}</span>
          <span className="text-xs text-muted-foreground">{row.original.slug}</span>
        </div>
      ),
    },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "activeUsers", header: "Active users" },
    { accessorKey: "activeAdmins", header: "Admins" },
    { accessorKey: "openInvitations", header: "Open invitations" },
    {
      accessorKey: "supportUntil",
      header: "Support access",
      cell: ({ row }) =>
        row.original.supportUntil ? `until ${formatDateTime(new Date(row.original.supportUntil))}` : "—",
    },
    { id: "actions", header: "", enableSorting: false, cell: ({ row }) => <RowActions row={row.original} /> },
  ];
  return <DataTable columns={columns} data={rows} searchPlaceholder="Search companies" emptyTitle="No companies yet" />;
}
