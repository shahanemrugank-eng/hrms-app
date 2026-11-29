import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSession } from "@/lib/auth/session";
import { safeNext } from "@/lib/safe-redirect";

import { SignOutButton } from "../sign-out-button";
import { MfaForm } from "./mfa-form";

export const metadata: Metadata = { title: "Two-step sign-in" };

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  const next = safeNext((await searchParams).next);
  if (session.aal2) redirect(next);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Two-step sign-in</CardTitle>
        <CardDescription>Required for administrators. Signed in as {session.email}.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <MfaForm next={next} />
        <SignOutButton />
      </CardContent>
    </Card>
  );
}
