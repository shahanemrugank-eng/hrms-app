import Link from "next/link";

import { cn } from "@/lib/utils";

export type AttendanceTab = "mine" | "team" | "exceptions" | "import" | "devices" | "register";

export function AttendanceTabs({ current, team, admin }: { current: AttendanceTab; team: boolean; admin: boolean }) {
  const tabs: { id: AttendanceTab; href: string; label: string }[] = [
    { id: "mine", href: "/attendance", label: "My attendance" },
    ...(team ? [{ id: "team" as const, href: "/attendance/team", label: "Daily" }] : []),
    ...(admin
      ? [
          { id: "exceptions" as const, href: "/attendance/exceptions", label: "Exceptions" },
          { id: "register" as const, href: "/attendance/register", label: "Register" },
          { id: "import" as const, href: "/attendance/import", label: "Import" },
          { id: "devices" as const, href: "/attendance/devices", label: "Devices and pins" },
        ]
      : []),
  ];
  return (
    <nav aria-label="Attendance sections" className="mb-6 flex gap-1 overflow-x-auto border-b">
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={current === t.id ? "page" : undefined}
          className={cn(
            "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium text-muted-foreground",
            current === t.id ? "border-primary text-foreground" : "border-transparent hover:text-foreground",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
