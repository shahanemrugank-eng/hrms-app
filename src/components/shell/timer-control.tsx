"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Play, Square, Timer, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { discardTimer, previewTimer, startTimer, stopTimer } from "@/features/time/actions";
import { formatMinutes, parseDuration } from "@/features/time/duration";
import { formatDate } from "@/lib/dates";

export interface TimerState {
  label: string;
  startedAt: string;
}

function elapsed(since: string, now: number) {
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function TimerControl({
  companyId,
  timer,
  options,
}: {
  companyId: string;
  timer: TimerState | null;
  options: { key: string; label: string }[];
}) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const [pending, start] = useTransition();
  const [review, setReview] = useState<{ work_date: string; max: number; value: string }[] | null>(null);

  useEffect(() => {
    if (!timer) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer]);

  const done = (res: { ok: boolean; error?: string; message?: string }) => {
    if (res.ok) toast.success(res.message ?? "Done");
    else toast.error(res.error);
    router.refresh();
  };

  function stop() {
    start(async () => {
      const res = await stopTimer(companyId);
      if (!res.ok && res.code === "timer_review") {
        const p = await previewTimer(companyId);
        if (p.ok)
          setReview(p.data.map((s) => ({ work_date: s.work_date, max: s.minutes, value: formatMinutes(s.minutes) })));
        return;
      }
      done(res);
    });
  }

  if (!timer) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" aria-label="Start timer" disabled={pending}>
            <Play /> <span className="hidden sm:inline">Start timer</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-y-auto">
          <DropdownMenuLabel>What are you working on?</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {options.map((o) => (
            <DropdownMenuItem key={o.key} onSelect={() => start(async () => done(await startTimer(companyId, o.key)))}>
              <span className="truncate">{o.label}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const reviewMinutes = review?.map((r) => parseDuration(r.value));
  const reviewValid = reviewMinutes?.every((m, i) => m !== null && m <= review![i]!.max);

  return (
    <>
      <div
        className="flex items-center gap-1 rounded-md border px-2 py-1 text-sm"
        role="timer"
        aria-label={`Timer: ${timer.label}`}
      >
        <Timer className="size-4 text-primary" aria-hidden />
        <span className="hidden max-w-40 truncate md:inline">{timer.label}</span>
        <span className="font-mono tabular-nums">{elapsed(timer.startedAt, now)}</span>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2"
          disabled={pending}
          onClick={stop}
          aria-label="Stop timer"
        >
          <Square className="size-3" /> Stop
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          disabled={pending}
          aria-label="Discard timer"
          onClick={() => start(async () => done(await discardTimer(companyId)))}
        >
          <X className="size-3" />
        </Button>
      </div>
      <AlertDialog open={!!review} onOpenChange={(o) => !o && setReview(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Review this timer</AlertDialogTitle>
            <AlertDialogDescription>
              It ran for more than 12 hours. Check the time for each day before saving (you can only reduce it).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-2">
            {review?.map((r, i) => (
              <label key={r.work_date} className="flex items-center gap-3 text-sm">
                <span className="w-32">{formatDate(r.work_date)}</span>
                <Input
                  className="h-8 w-24"
                  value={r.value}
                  aria-invalid={reviewMinutes?.[i] === null || (reviewMinutes?.[i] ?? 0) > r.max}
                  onChange={(e) =>
                    setReview((rs) => rs!.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))
                  }
                />
                <span className="text-muted-foreground">of {formatMinutes(r.max)}</span>
              </label>
            ))}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep running</AlertDialogCancel>
            <Button
              disabled={!reviewValid || pending}
              onClick={() =>
                start(async () => {
                  const res = await stopTimer(
                    companyId,
                    review!.map((r, i) => ({ work_date: r.work_date, minutes: reviewMinutes![i]! })),
                  );
                  setReview(null);
                  done(res);
                })
              }
            >
              Save time
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
