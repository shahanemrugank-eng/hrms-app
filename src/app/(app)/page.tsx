import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { requireCompanyPage } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/capabilities";

export default async function HomePage() {
  const { session, company } = await requireCompanyPage("company.read", "/");
  const greeting = session.fullName ? `Welcome, ${session.fullName.split(" ")[0]}` : "Welcome";
  return (
    <>
      <PageHeader
        title={greeting}
        description={
          company.supportMode
            ? `${company.name} · support view`
            : `${company.name} · ${company.role ? ROLE_LABELS[company.role] : ""}`
        }
      />
      <EmptyState
        title="Nothing to show yet"
        description="Leave, people and work will appear here as they are added."
      />
    </>
  );
}
