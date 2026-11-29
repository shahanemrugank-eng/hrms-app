"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { downloadText } from "@/components/shared/download";
import { Button } from "@/components/ui/button";
import { exportPersonData } from "@/features/reports/actions";

/** For a privacy request: everything held about this person, as a JSON file. The export is audited. */
export function ExportPersonData({ companyId, employeeId }: { companyId: string; employeeId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => {
        if (!window.confirm("Download all personal data held about this person? This is recorded in the audit log."))
          return;
        start(async () => {
          const res = await exportPersonData(companyId, employeeId);
          if (res.ok) downloadText(res.data!.json, res.data!.fileName, "application/json");
          else toast.error(res.error);
        });
      }}
    >
      {pending ? "Preparing…" : "Export personal data"}
    </Button>
  );
}
