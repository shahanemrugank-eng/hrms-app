import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getActiveCompany, getSession } from "@/lib/auth/session";

import { SignOutButton } from "../sign-out-button";

export const metadata: Metadata = { title: "No access" };

export default async function NoAccessPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (await getActiveCompany()) redirect("/");
  const suspended = session.companies.filter((c) => c.status === "suspended");

  return (
    <Card>
      <CardHeader>
        <CardTitle>No active company</CardTitle>
        <CardDescription>
          {suspended.length
            ? `${suspended.map((c) => c.name).join(", ")} ${suspended.length > 1 ? "are" : "is"} suspended. Contact your administrator.`
            : "Your account is not part of any active company. Ask your administrator for an invitation."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <SignOutButton />
      </CardContent>
    </Card>
  );
}
