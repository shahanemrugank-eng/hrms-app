import Link from "next/link";

import { cn } from "@/lib/utils";

export function PayrollTabs({ current }: { current: "runs" | "salaries" | "adjustments" }) {
  const tabs = [
    { id: "runs", href: "/payroll", label: "Payroll runs" },
    { id: "salaries", href: "/payroll/salaries", label: "Salaries" },
    { id: "adjustments", href: "/payroll/adjustments", label: "Adjustments" },
  ];
  return (
    <nav aria-label="Payroll sections" className="mb-6 flex gap-1 overflow-x-auto border-b">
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
