import Link from "next/link";

import { cn } from "@/lib/utils";

export function TimeTabs({ current, showTeam }: { current: "mine" | "absences" | "team"; showTeam: boolean }) {
  const tabs = [
    { id: "mine", href: "/time", label: "My timesheet" },
    { id: "absences", href: "/time/absences", label: "My absences" },
    ...(showTeam ? [{ id: "team", href: "/time/team", label: "Team" }] : []),
  ];
  return (
    <nav aria-label="Time sections" className="mb-6 flex gap-1 border-b">
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={current === t.id ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 px-3 py-2 text-sm font-medium text-muted-foreground",
            current === t.id ? "border-primary text-foreground" : "border-transparent hover:text-foreground",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
