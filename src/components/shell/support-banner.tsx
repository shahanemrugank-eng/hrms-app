import { Eye } from "lucide-react";

import { Button } from "@/components/ui/button";
import { exitSupportView } from "@/features/platform/actions";

export function SupportBanner({ companyName }: { companyName: string }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 border-b border-warning/40 bg-warning/15 px-4 py-2 text-sm md:px-6"
    >
      <Eye className="size-4" aria-hidden />
      <span className="flex-1">
        Read-only support view of <strong>{companyName}</strong>. Nothing can be changed. This visit is logged.
      </span>
      <form action={exitSupportView}>
        <Button size="sm" variant="outline" type="submit">
          Leave support view
        </Button>
      </form>
    </div>
  );
}
