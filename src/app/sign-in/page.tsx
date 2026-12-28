import type { Metadata } from "next";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { env } from "@/lib/env";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <h1 className="text-lg font-semibold">Sign in to StockDesk</h1>
          <CardDescription>
            Accounts are created by the store owner.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SignInForm appUrl={new URL(env.BETTER_AUTH_URL).origin} />
        </CardContent>
      </Card>
    </main>
  );
}
