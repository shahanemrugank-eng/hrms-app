import { redirect } from "next/navigation";

import { AppShell } from "@/components/shell/app-shell";
import { SupportBanner } from "@/components/shell/support-banner";
import { getActiveCompany, requireSession } from "@/lib/auth/session";
import { shellProps } from "@/lib/auth/shell-data";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const company = await getActiveCompany();
  if (!company && !session.isPlatformAdmin) redirect("/no-access");

  const props = await shellProps(session, company, company ? "company" : "platform");
  return (
    <AppShell {...props} banner={company?.supportMode ? <SupportBanner companyName={company.name} /> : null}>
      {children}
    </AppShell>
  );
}
