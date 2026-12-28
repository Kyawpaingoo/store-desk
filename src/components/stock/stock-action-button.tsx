import { Button } from "@/components/ui/button";
import { loadPageForNewSession } from "@/lib/auth-client";
import type { StockErrorMessage } from "./stock-error";

interface StockActionButtonProps {
  action: StockErrorMessage["action"];
  onRetry: () => void;
}

export function StockActionButton({ action, onRetry }: StockActionButtonProps) {
  if (action === "none") return null;

  return action === "signIn" ? (
    <Button variant="outline" onClick={() => loadPageForNewSession("/sign-in")}>
      Sign in
    </Button>
  ) : (
    <Button variant="outline" onClick={onRetry}>
      Try again
    </Button>
  );
}
