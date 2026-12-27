"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { authClient, loadPageForNewSession } from "@/lib/auth-client";

const SIGN_OUT_FAILED = "Could not sign out. Try again.";

async function signOut(): Promise<string | null> {
  try {
    const { error } = await authClient.signOut();
    if (error) return SIGN_OUT_FAILED;
  } catch {
    return SIGN_OUT_FAILED;
  }

  loadPageForNewSession("/sign-in");
  return null;
}

export function SignOutButton() {
  const [error, formAction, isPending] = useActionState(signOut, null);

  return (
    <form action={formAction} className="flex items-center gap-3">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" variant="outline" disabled={isPending}>
        Sign out
      </Button>
    </form>
  );
}
