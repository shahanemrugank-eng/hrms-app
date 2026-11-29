import { Home, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/**
 * Left-menu entries. Each module adds its own entry here when it ships.
 * Later, items are filtered by capability (module 01).
 */
export const navItems: NavItem[] = [{ href: "/", label: "Home", icon: Home }];

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
