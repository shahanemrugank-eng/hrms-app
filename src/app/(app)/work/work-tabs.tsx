import Link from "next/link";

import { cn } from "@/lib/utils";

export function WorkTabs({
  current,
  showWorkload,
}: {
  current: "projects" | "mine" | "workload";
  showWorkload: boolean;
}) {
  const tabs = [
    { id: "projects", href: "/work", label: "Projects" },
    { id: "mine", href: "/work/my-tasks", label: "My tasks" },
    ...(showWorkload ? [{ id: "workload", href: "/work/workload", label: "Team workload" }] : []),
  ];
  return (
    <nav aria-label="Work sections" className="mb-6 flex gap-1 border-b">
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
