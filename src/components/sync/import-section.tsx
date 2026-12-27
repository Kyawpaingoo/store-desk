"use client";

import { useId, useRef } from "react";
import { canRetry } from "@/components/request";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useImport } from "@/hooks/use-import";
import { loadPageForNewSession } from "@/lib/auth-client";
import { LastImport, RunningImport } from "./import-details";
import {
  describeImportError,
  isRetrying,
  isRunning,
  type ImportErrorMessage,
} from "./import-run";
import { importAnnouncement } from "./import-text";

export function ImportSection() {
  const titleId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const { latest, process, start, startImport } = useImport();

  const run = latest.data;
  const isActive = isRunning(run);
  const isTryingAgain = Boolean(run && isRetrying(process.data, run));
  const isBusy = isActive || start.isPending;
  const problem = findProblem();

  function findProblem(): ImportErrorMessage | null {
    if (isActive && process.error && !process.isFetching) {
      return describeImportError(process.error, "The import stopped");
    }
    if (!isBusy && start.error && start.variables === (run?.id ?? null)) {
      const message = describeImportError(
        start.error,
        "Could not start the import",
      );
      // The import button is right below.
      return message.action === "retry"
        ? { ...message, action: "none" }
        : message;
    }
    if (latest.error && (run === undefined || !canRetry(latest.error))) {
      return describeImportError(latest.error, "Could not load the last import");
    }
    return null;
  }

  function retry() {
    // The pressed button is about to disappear.
    sectionRef.current?.focus();
    if (isActive && process.error) void process.refetch();
    else void latest.refetch();
  }

  function announcement() {
    if (latest.isPending) return "Loading the last import...";
    return run ? importAnnouncement(run, isTryingAgain) : "";
  }

  function buttonText() {
    if (isActive) return "Import in progress";
    if (start.isPending) return "Starting...";
    return run?.status === "failed" ? "Start a new import" : "Import from Shopify";
  }

  return (
    <section
      ref={sectionRef}
      aria-labelledby={titleId}
      tabIndex={-1}
      className="max-w-2xl rounded-xl outline-offset-4 outline-foreground focus-visible:outline-2"
    >
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 id={titleId}>Import from Shopify</h2>
          </CardTitle>
          <CardDescription>
            Copies all products, variants, locations and stock levels from
            Shopify into StockDesk, and removes the ones Shopify no longer has.
            It changes nothing in Shopify.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-4 *:max-w-full">
          <p role="status" className="sr-only">
            {announcement()}
          </p>
          <div className="w-full empty:hidden">
            {latest.isPending && <Skeleton className="h-36 w-full" />}
            {run === null && <p>No import has run yet.</p>}
            {run && isActive && (
              <RunningImport run={run} isRetrying={isTryingAgain} />
            )}
            {run && !isActive && <LastImport run={run} />}
          </div>
          {problem && <ImportProblem problem={problem} onRetry={retry} />}
          {run !== undefined && (
            <Button
              aria-disabled={isBusy}
              className="aria-disabled:cursor-default aria-disabled:opacity-50"
              onClick={startImport}
            >
              {buttonText()}
            </Button>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

const ACTION_LABELS = {
  retry: "Try again",
  reload: "Reload page",
  signIn: "Sign in",
};

interface ImportProblemProps {
  problem: ImportErrorMessage;
  onRetry: () => void;
}

function ImportProblem({ problem, onRetry }: ImportProblemProps) {
  const { title, text, action } = problem;

  function handleClick() {
    if (action === "signIn") loadPageForNewSession("/sign-in");
    else if (action === "reload") window.location.reload();
    else onRetry();
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <div role="alert">
        <p className="font-medium text-destructive">{title}</p>
        <p>{text}</p>
      </div>
      {action !== "none" && (
        <Button variant="outline" onClick={handleClick}>
          {ACTION_LABELS[action]}
        </Button>
      )}
    </div>
  );
}
