"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-start gap-6 px-6 py-16">
      <div role="alert" className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          Something went wrong
        </h1>
        <p className="text-muted-foreground">
          This page could not be loaded. Try again in a moment.
        </p>
      </div>
      <Button onClick={() => retry()}>Try again</Button>
    </main>
  );
}
