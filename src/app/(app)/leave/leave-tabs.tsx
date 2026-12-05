import Link from "next/link";

import { cn } from "@/lib/utils";

export function LeaveTabs({ current }: { current: "mine" | "team" }) {
  const tabs = [
    { id: "mine", href: "/leave", label: "My leave" },
    { id: "team", href: "/leave/team", label: "Team calendar" },
  ];
  return (
    <nav aria-label="Leave sections" className="mb-6 flex gap-1 border-b">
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
