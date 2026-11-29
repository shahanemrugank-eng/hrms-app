import { EmptyState } from "@/components/shared/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Json } from "@/lib/database.types";
import { formatDateTime } from "@/lib/dates";

export interface AuditRow {
  id: number;
  created_at: string;
  action: string;
  entity: string;
  entity_id: string | null;
  actor: string;
  before: Json | null;
  after: Json | null;
}

/** Shows which fields changed: "role: member → manager". */
export function describeChange(before: Json | null, after: Json | null): string {
  const b = (before && typeof before === "object" && !Array.isArray(before) ? before : {}) as Record<string, Json>;
  const a = (after && typeof after === "object" && !Array.isArray(after) ? after : {}) as Record<string, Json>;
  if (!before) return "";
  const skip = new Set(["updated_at", "created_at"]);
  return Object.keys(a)
    .filter((k) => !skip.has(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .map((k) => `${k}: ${fmt(b[k])} → ${fmt(a[k])}`)
    .join("; ");
}

function fmt(v: Json | undefined): string {
  if (v === null || v === undefined) return "—";
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

export function AuditTable({ rows, timezone }: { rows: AuditRow[]; timezone: string }) {
  if (!rows.length) return <EmptyState title="No events yet" />;
  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>When</TableHead>
            <TableHead>Who</TableHead>
            <TableHead>Action</TableHead>
            <TableHead>Change</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="text-muted-foreground">
                {formatDateTime(new Date(r.created_at), timezone)}
              </TableCell>
              <TableCell>{r.actor}</TableCell>
              <TableCell className="font-mono text-xs">{r.action}</TableCell>
              <TableCell
                className="max-w-md truncate text-xs text-muted-foreground"
                title={describeChange(r.before, r.after)}
              >
                {describeChange(r.before, r.after)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
