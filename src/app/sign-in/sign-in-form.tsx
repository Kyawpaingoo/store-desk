"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient, loadPageForNewSession } from "@/lib/auth-client";

const SIGN_IN_FAILED = "Could not sign in. Try again.";

interface SignInState {
  email: string;
  error: string | null;
  isWrongAddress?: boolean;
}

async function signIn(
  _previous: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const email = String(formData.get("email"));
  const password = String(formData.get("password"));

  try {
    const { error } = await authClient.signIn.email({ email, password });
    if (error) {
      return {
        email,
        error: messageFor(error.status),
        isWrongAddress: error.status === 403,
      };
    }
  } catch {
    return { email, error: SIGN_IN_FAILED };
  }

  loadPageForNewSession("/");
  return { email, error: null };
}

function messageFor(status: number) {
  if (status === 400 || status === 401) return "Wrong email or password.";
  if (status === 403) return "You cannot sign in at this address.";
  if (status === 429) return "Too many attempts. Wait a moment and try again.";
  return SIGN_IN_FAILED;
}

/** `appUrl` is the only address that the server accepts sign-ins from. */
export function SignInForm({ appUrl }: { appUrl: string }) {
  const [state, formAction, isPending] = useActionState(signIn, {
    email: "",
    error: null,
  });

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          defaultValue={state.email}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
          {state.isWrongAddress && (
            <>
              {" "}
              Go to{" "}
              <a href={`${appUrl}/sign-in`} className="underline">
                {appUrl}
              </a>
              .
            </>
          )}
        </p>
      )}
      <Button type="submit" disabled={isPending}>
        {isPending ? "Signing in..." : "Sign in"}
      </Button>
    </form>
  );
}
