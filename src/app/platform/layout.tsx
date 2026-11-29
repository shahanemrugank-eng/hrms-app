import { notFound } from "next/navigation";

import { AppShell } from "@/components/shell/app-shell";
import { requireSession } from "@/lib/auth/session";
import { shellProps } from "@/lib/auth/shell-data";

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession("/platform");
  if (!session.isPlatformAdmin) notFound();
  const props = await shellProps(session, null, "platform");
  return <AppShell {...props}>{children}</AppShell>;
}
