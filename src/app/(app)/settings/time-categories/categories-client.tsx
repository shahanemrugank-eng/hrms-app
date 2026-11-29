"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveCategory } from "@/features/time/actions";

export function Categories({
  companyId,
  categories,
  readOnly,
}: {
  companyId: string;
  categories: { id: string; name: string; active: boolean }[];
  readOnly: boolean;
}) {
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const run = (p: Promise<{ ok: boolean; error?: string; message?: string }>, after?: () => void) =>
    start(async () => {
      const res = await p;
      if (res.ok) {
        toast.success(res.message ?? "Saved");
        after?.();
      } else toast.error(res.error);
    });
  return (
    <div className="grid max-w-md gap-4">
      {readOnly ? null : (
        <div className="flex gap-2">
          <Input
            aria-label="New category"
            placeholder="New category"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            disabled={pending || !name.trim()}
            onClick={() => run(saveCategory(companyId, null, name, true), () => setName(""))}
          >
            Add
          </Button>
        </div>
      )}
      <ul className="divide-y rounded-md border">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center gap-3 p-3 text-sm">
            <span className={c.active ? "flex-1" : "flex-1 text-muted-foreground line-through"}>{c.name}</span>
            {readOnly ? null : (
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => run(saveCategory(companyId, c.id, c.name, !c.active))}
              >
                {c.active ? "Deactivate" : "Reactivate"}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
