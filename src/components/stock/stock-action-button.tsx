import { Button } from "@/components/ui/button";
import { loadPageForNewSession } from "@/lib/auth-client";
import type { StockErrorMessage } from "./stock-error";

export type StockAction = StockErrorMessage["action"] | "loadMore";

const LABELS = {
  loadMore: "Load more rows",
  retry: "Try again",
  restart: "Load again",
  signIn: "Sign in",
};

interface StockActionButtonProps {
  action: StockAction;
  isLoading?: boolean;
  onLoad: () => void;
  onRestart: () => void;
}

export function StockActionButton({
  action,
  isLoading = false,
  onLoad,
  onRestart,
}: StockActionButtonProps) {
  if (action === "none") return null;

  function handleClick() {
    if (isLoading) return;
    if (action === "signIn") loadPageForNewSession("/sign-in");
    else if (action === "restart") onRestart();
    else onLoad();
  }

  return (
    <Button
      variant="outline"
      aria-disabled={isLoading}
      className="aria-disabled:cursor-default aria-disabled:opacity-50"
      onClick={handleClick}
    >
      {isLoading ? "Loading more rows..." : LABELS[action]}
    </Button>
  );
}
