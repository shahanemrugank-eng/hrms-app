"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Field, FormError, SubmitButton } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { signIn } from "@/features/auth/actions";

export function SignInForm({ next }: { next: string }) {
  const [state, action] = useActionState(signIn, null);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <FormError state={state} />
      <SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton>
      <Link href="/forgot-password" className="text-center text-sm text-muted-foreground hover:underline">
        Forgot your password?
      </Link>
    </form>
  );
}
