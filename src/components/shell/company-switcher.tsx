"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { switchCompany } from "@/features/company/actions";

export interface SwitcherCompany {
  id: string;
  name: string;
  suspended: boolean;
}

export function CompanySwitcher({ companies, activeId }: { companies: SwitcherCompany[]; activeId?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const active = companies.find((c) => c.id === activeId);
  if (companies.length === 0) return null;

  if (companies.length === 1 && active) {
    return <span className="truncate text-sm font-medium">{active.name}</span>;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="max-w-56 justify-between gap-2"
          disabled={pending}
          aria-label="Switch company"
        >
          <span className="truncate">{active?.name ?? "Choose company"}</span>
          <ChevronsUpDown className="size-4 opacity-60" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>Companies</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {companies.map((c) => (
          <DropdownMenuItem
            key={c.id}
            disabled={c.suspended}
            onSelect={() =>
              startTransition(async () => {
                const res = await switchCompany(c.id);
                if (!res.ok) toast.error(res.error);
                router.refresh();
              })
            }
          >
            <Check className={c.id === activeId ? "opacity-100" : "opacity-0"} aria-hidden />
            <span className="truncate">{c.name}</span>
            {c.suspended ? <span className="ml-auto text-xs text-muted-foreground">Suspended</span> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
