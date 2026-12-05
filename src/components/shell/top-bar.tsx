"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, LogOut, Menu, Shield, UserCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { signOut } from "@/features/auth/actions";

import { CompanySwitcher, type SwitcherCompany } from "./company-switcher";
import { TimerControl, type TimerState } from "./timer-control";
import { Brand, SidebarNav, type NavSection } from "./sidebar-nav";

export interface TopBarProps {
  sections: NavSection[];
  companies: SwitcherCompany[];
  activeCompanyId?: string;
  title?: string;
  user: { name: string; email: string; isPlatformAdmin: boolean };
  unread: number;
  timer?: { companyId: string; running: TimerState | null; options: { key: string; label: string }[] } | null;
}

export function TopBar({ sections, companies, activeCompanyId, title, user, unread, timer }: TopBarProps) {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur md:px-6">
      <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" onClick={() => setOpen(true)}>
        <Menu />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Main navigation</SheetDescription>
          <Brand />
          <SidebarNav sections={sections} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 items-center">
        {title ? (
          <span className="truncate text-sm font-medium">{title}</span>
        ) : (
          <CompanySwitcher companies={companies} activeId={activeCompanyId} />
        )}
      </div>

      {timer ? <TimerControl companyId={timer.companyId} timer={timer.running} options={timer.options} /> : null}
      <Button asChild variant="ghost" size="icon" className="relative">
        <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell />
          {unread ? (
            <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
        </Link>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Account">
            <UserCircle />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="grid">
            <span className="truncate">{user.name || user.email}</span>
            <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {user.isPlatformAdmin ? (
            <DropdownMenuItem asChild>
              <Link href="/platform">
                <Shield /> Platform console
              </Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={() => signOut()}>
            <LogOut /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
