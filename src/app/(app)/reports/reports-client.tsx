"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { downloadText } from "@/components/shared/download";
import { Button } from "@/components/ui/button";
import { exportReport } from "@/features/reports/actions";
import type { ReportKind } from "@/features/reports/data";

export function ExportButton({
  companyId,
  kind,
  params,
}: {
  companyId: string;
  kind: ReportKind;
  params: { from: string; to: string; year: number; month: string };
}) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await exportReport(companyId, kind, params);
          if (res.ok) downloadText(res.data!.csv, res.data!.fileName);
          else toast.error(res.error);
        })
      }
    >
      {pending ? "Preparing…" : "Download CSV"}
    </Button>
  );
}
