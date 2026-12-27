"use client";

import { startTransition, useActionState } from "react";
import { flushSync } from "react-dom";
import { editCount } from "@/components/stock/discard-edits-button";
import {
  useStockEdits,
  useStockEditsDispatch,
} from "@/components/stock/stock-edits-provider";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { authClient, loadPageForNewSession } from "@/lib/auth-client";

const SIGN_OUT_FAILED = "Could not sign out. Try again.";

export function SignOutButton() {
  const { edits } = useStockEdits();
  const dispatch = useStockEditsDispatch();
  const [error, signOut, isPending] = useActionState(
    async (): Promise<string | null> => {
      try {
        const { error } = await authClient.signOut();
        if (error) return SIGN_OUT_FAILED;
      } catch {
        return SIGN_OUT_FAILED;
      }

      // The user has agreed to lose the edits, so the browser must not ask again.
      flushSync(() => dispatch({ type: "discardAll" }));
      loadPageForNewSession("/sign-in");
      return null;
    },
    null,
  );

  const button = (
    <Button
      type="button"
      variant="outline"
      disabled={isPending}
      onClick={edits.size > 0 ? undefined : () => startTransition(signOut)}
    >
      Sign out
    </Button>
  );

  return (
    <div className="flex items-center gap-3">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {edits.size === 0 ? (
        button
      ) : (
        <AlertDialog>
          <AlertDialogTrigger asChild>{button}</AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Sign out and lose {editCount(edits.size)}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                The edits are only in this browser tab. They are not saved, and
                Shopify is not changed.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Stay signed in</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => startTransition(signOut)}
              >
                Sign out
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
