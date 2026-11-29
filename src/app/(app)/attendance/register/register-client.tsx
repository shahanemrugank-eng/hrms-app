"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { exportRegister } from "@/features/attendance/actions";

export function ExportRegister({ companyId, month, timezone }: { companyId: string; month: string; timezone: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await exportRegister(companyId, month, timezone);
          if (!res.ok) return void toast.error(res.error);
          const url = URL.createObjectURL(new Blob([res.data!.csv], { type: "text/csv;charset=utf-8" }));
          const a = document.createElement("a");
          a.href = url;
          a.download = res.data!.fileName;
          a.click();
          URL.revokeObjectURL(url);
        })
      }
    >
      {pending ? "Preparing…" : "Download CSV"}
    </Button>
  );
}
