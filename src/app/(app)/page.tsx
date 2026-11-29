import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";

export default function HomePage() {
  return (
    <>
      <PageHeader title="Home" description="Your day at a glance." />
      <EmptyState title="Nothing to show yet" description="Modules will add their widgets here." />
    </>
  );
}
