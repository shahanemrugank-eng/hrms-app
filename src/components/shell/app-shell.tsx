import { Brand, SidebarNav, type NavSection } from "./sidebar-nav";
import { TopBar, type TopBarProps } from "./top-bar";

/** Left menu on desktop, drawer on phones, top bar, scrolling content area. */
export function AppShell({
  children,
  banner,
  ...topBar
}: TopBarProps & { children: React.ReactNode; banner?: React.ReactNode; sections: NavSection[] }) {
  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r bg-muted/30 md:flex">
        <Brand />
        <SidebarNav sections={topBar.sections} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar {...topBar} />
        {banner}
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
