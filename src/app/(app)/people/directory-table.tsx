"use client";

import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";

import { DataTable } from "@/components/shared/data-table";
import { PersonAvatar } from "@/components/shared/person-avatar";
import { StatusBadge } from "@/components/shared/status-badge";
import type { DirectoryEntry } from "@/features/people/queries";

const columns: ColumnDef<DirectoryEntry, unknown>[] = [
  {
    accessorKey: "name",
    header: "Name",
    cell: ({ row }) => (
      <Link href={`/people/${row.original.employeeId}`} className="flex items-center gap-3 hover:underline">
        <PersonAvatar name={row.original.name} src={row.original.photoUrl} size="sm" />
        <span className="grid">
          <span className="font-medium">{row.original.name}</span>
          <span className="text-xs text-muted-foreground">{row.original.email}</span>
        </span>
      </Link>
    ),
  },
  { accessorKey: "code", header: "Code" },
  { accessorKey: "designation", header: "Designation", cell: ({ getValue }) => (getValue() as string) || "—" },
  { accessorKey: "department", header: "Department", cell: ({ getValue }) => (getValue() as string) || "—" },
  { accessorKey: "managerName", header: "Manager", cell: ({ getValue }) => (getValue() as string) || "—" },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => (
      <StatusBadge status={row.original.status} label={row.original.status === "invited" ? "Invited" : undefined} />
    ),
  },
];

export function DirectoryTable({ people }: { people: DirectoryEntry[] }) {
  return (
    <DataTable
      columns={columns}
      data={people}
      searchPlaceholder="Search by name, code, team…"
      emptyTitle="No people yet"
      emptyDescription="Add people one by one or import a CSV."
      pageSize={50}
    />
  );
}
