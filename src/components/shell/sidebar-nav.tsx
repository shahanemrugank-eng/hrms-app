"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  Clock,
  Contact,
  Fingerprint,
  Home,
  KanbanSquare,
  Landmark,
  Layers,
  List,
  Megaphone,
  Plane,
  Receipt,
  Scale,
  ScrollText,
  Settings2,
  Shield,
  Tag,
  Timer,
  UserPlus,
  Laptop,
  Briefcase,
  LogOut,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

import { isActive, type NavIcon, type NavItem } from "./nav";

const icons: Record<NavIcon, LucideIcon> = {
  home: Home,
  users: Users,
  building: Building2,
  scroll: ScrollText,
  bell: Bell,
  shield: Shield,
  contact: Contact,
  megaphone: Megaphone,
  calendar: CalendarDays,
  layers: Layers,
  clock: Clock,
  plane: Plane,
  check: CheckSquare,
  list: List,
  scale: Scale,
  kanban: KanbanSquare,
  timer: Timer,
  tag: Tag,
  fingerprint: Fingerprint,
  settings: Settings2,
  wallet: Wallet,
  receipt: Receipt,
  landmark: Landmark,
  chart: BarChart3,
  clipboard: ClipboardCheck,
  userPlus: UserPlus,
  laptop: Laptop,
  briefcase: Briefcase,
  logOut: LogOut,
};

export interface NavSection {
  title?: string;
  items: Pick<NavItem, "href" | "label" | "icon">[];
}

export function SidebarNav({ sections, onNavigate }: { sections: NavSection[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-4 p-3">
      {sections.map((section, i) => (
        <div key={section.title ?? i} className="flex flex-col gap-1">
          {section.title ? (
            <p className="px-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {section.title}
            </p>
          ) : null}
          {section.items.map(({ href, label, icon }) => {
            const Icon = icons[icon];
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
                  active && "bg-accent text-accent-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function Brand() {
  return (
    <Link href="/" className="flex h-14 items-center gap-2 px-6 font-semibold">
      <span className="grid size-7 place-items-center rounded-md bg-primary text-xs text-primary-foreground">HR</span>
      HRMS
    </Link>
  );
}
