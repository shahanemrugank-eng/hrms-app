"use client";

import { useEffect } from "react";

import { ErrorState } from "@/components/shared/states";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  // Never show raw error messages to users; they may contain internal details.
  return <ErrorState onRetry={reset} />;
}
