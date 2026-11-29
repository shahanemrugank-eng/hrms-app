"use client";

import { useActionState } from "react";

import { Field, FormError, SubmitButton } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { acceptInvitation, createAccountAndAccept } from "@/features/invitations/actions";

export function AcceptAsSignedIn({ token }: { token: string }) {
  const [state, action] = useActionState(acceptInvitation, null);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="token" value={token} />
      <FormError state={state} />
      <SubmitButton pendingLabel="Joining…">Accept invitation</SubmitButton>
    </form>
  );
}

export function CreateAccountForm({ token, email }: { token: string; email: string }) {
  const [state, action] = useActionState(createAccountAndAccept, null);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      <Field label="Email" htmlFor="email">
        <Input id="email" value={email} disabled readOnly />
      </Field>
      <Field label="Full name" htmlFor="fullName">
        <Input id="fullName" name="fullName" autoComplete="name" required autoFocus />
      </Field>
      <Field
        label="Password"
        htmlFor="password"
        hint="At least 10 characters, with upper case, lower case and a digit."
      >
        <Input id="password" name="password" type="password" autoComplete="new-password" required />
      </Field>
      <Field label="Confirm password" htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <FormError state={state} />
      <SubmitButton pendingLabel="Creating account…">Create account and join</SubmitButton>
    </form>
  );
}
