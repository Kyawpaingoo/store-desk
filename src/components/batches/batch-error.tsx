import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";
import type { BatchErrorMessage } from "./batch-progress";

interface BatchErrorProps {
  message: BatchErrorMessage;
  onRetry?: () => void;
}

export function BatchError({ message, onRetry }: BatchErrorProps) {
  return (
    <Message title={message.title} text={message.text} isError>
      {(message.needsSignIn || onRetry) && (
        <div className="flex gap-2">
          {message.needsSignIn && (
            <Button variant="outline" asChild>
              <a href="/sign-in" target="_blank" rel="noreferrer">
                Sign in in a new tab
              </a>
            </Button>
          )}
          {onRetry && (
            <Button variant="outline" onClick={onRetry}>
              Try again
            </Button>
          )}
        </div>
      )}
    </Message>
  );
}
