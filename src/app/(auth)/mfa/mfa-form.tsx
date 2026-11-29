"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { Field } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";

type Stage =
  | { kind: "loading" }
  | { kind: "enroll"; factorId: string; qr: string; secret: string }
  | { kind: "verify"; factorId: string }
  | { kind: "error"; message: string };

/** Set up (first time) or enter an authenticator-app code. */
export function MfaForm({ next }: { next: string }) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    // Enrol once per visit: a second run (React runs effects twice in development) would replace the
    // factor whose key is on screen.
    if (started.current) return;
    started.current = true;
    const supabase = createClient();
    (async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) return setStage({ kind: "error", message: "Could not load two-step settings. Sign in again." });
      const verified = data.totp.find((f) => f.status === "verified");
      if (verified) return setStage({ kind: "verify", factorId: verified.id });

      // Remove half-finished set-ups before starting a new one.
      for (const f of data.all.filter((f) => f.status === "unverified")) {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const enrolled = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Authenticator ${Date.now()}`,
      });
      if (enrolled.error) return setStage({ kind: "error", message: "Could not start set-up. Try again." });
      setStage({
        kind: "enroll",
        factorId: enrolled.data.id,
        qr: enrolled.data.totp.qr_code,
        secret: enrolled.data.totp.secret,
      });
    })();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (stage.kind !== "enroll" && stage.kind !== "verify") return;
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: stage.factorId, code: code.trim() });
    setBusy(false);
    if (error) return setError("That code is not right. Check the time on your phone and try again.");
    router.replace(next);
    router.refresh();
  }

  if (stage.kind === "loading") {
    return <Loader2 className="mx-auto size-6 animate-spin text-muted-foreground" aria-label="Loading" />;
  }
  if (stage.kind === "error")
    return (
      <p role="alert" className="text-sm text-destructive">
        {stage.message}
      </p>
    );

  return (
    <form onSubmit={submit} className="grid gap-4">
      {stage.kind === "enroll" ? (
        <div className="grid gap-3 text-sm">
          <p>Scan this code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…).</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL from Supabase */}
          <img
            src={stage.qr}
            alt="QR code for your authenticator app"
            className="mx-auto size-48 rounded-md bg-white p-2"
          />
          <p className="text-muted-foreground">
            Can&apos;t scan? Enter this key:{" "}
            <code data-testid="totp-secret" className="break-all font-mono text-foreground">
              {stage.secret}
            </code>
          </p>
        </div>
      ) : (
        <p className="text-sm">Enter the 6-digit code from your authenticator app.</p>
      )}
      <Field label="Code" htmlFor="code">
        <Input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
          autoFocus
        />
      </Field>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={busy || code.trim().length !== 6}>
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {stage.kind === "enroll" ? "Turn on two-step sign-in" : "Verify"}
      </Button>
    </form>
  );
}
