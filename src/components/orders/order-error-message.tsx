import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";
import type { OrderErrorMessage } from "./order-error";

interface OrderErrorProps {
  message: OrderErrorMessage;
  reloadLabel: string;
  onReload: () => void;
}

export function OrderError({ message, reloadLabel, onReload }: OrderErrorProps) {
  return (
    <Message title={message.title} text={message.text} isError>
      {message.needsReload && (
        <Button variant="outline" onClick={onReload}>
          {reloadLabel}
        </Button>
      )}
      {message.needsSignIn && (
        <Button variant="outline" asChild>
          <a href="/sign-in" target="_blank" rel="noreferrer">
            Sign in in a new tab
          </a>
        </Button>
      )}
    </Message>
  );
}
