import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSession } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/capabilities";
import { createClient } from "@/lib/supabase/server";

import { SignOutButton } from "../../sign-out-button";
import { AcceptAsSignedIn, CreateAccountForm } from "./invite-forms";

export const metadata: Metadata = { title: "Invitation", referrer: "no-referrer" };

const STATE_MESSAGES: Record<string, string> = {
  used: "This invitation has already been used. Sign in instead.",
  expired: "This invitation has expired. Ask your administrator to send a new one.",
  revoked: "This invitation was withdrawn. Ask your administrator if you think this is a mistake.",
  company_suspended: "This company's account is suspended.",
};

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const [{ data }, session] = await Promise.all([supabase.rpc("get_invitation", { p_token: token }), getSession()]);
  const invitation = data?.[0];

  if (!invitation || invitation.state !== "valid") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Invitation not available</CardTitle>
          <CardDescription>
            {invitation ? STATE_MESSAGES[invitation.state] : "This invitation link is not valid."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" className="w-full">
            <Link href="/sign-in">Go to sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const header = (
    <CardHeader>
      <CardTitle>Join {invitation.company_name}</CardTitle>
      <CardDescription>
        You have been invited as {ROLE_LABELS[invitation.role].toLowerCase()} ({invitation.email}).
      </CardDescription>
    </CardHeader>
  );

  if (session) {
    const matches = session.email === invitation.email;
    return (
      <Card>
        {header}
        <CardContent className="grid gap-3">
          {matches ? (
            <AcceptAsSignedIn token={token} />
          ) : (
            <p className="text-sm text-destructive">
              You are signed in as {session.email}. Sign out, then open this link again.
            </p>
          )}
          <SignOutButton />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      {header}
      <CardContent className="grid gap-4">
        <CreateAccountForm token={token} email={invitation.email} />
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link className="underline" href={`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`}>
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
