import type { Metadata } from "next";
import { Suspense } from "react";
import { Message } from "@/components/message";
import { ImportSection } from "@/components/sync/import-section";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageSession } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <h1 className="text-lg font-semibold tracking-tight">Settings</h1>
      <Suspense fallback={<SettingsSkeleton />}>
        <Settings />
      </Suspense>
    </main>
  );
}

async function Settings() {
  const { user } = await requirePageSession();
  if (user.role !== "manager") {
    return (
      <Message
        title="Settings are for managers only"
        text="Ask a manager if something here needs to change."
      />
    );
  }

  return <ImportSection />;
}

function SettingsSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading settings...</span>
      <Skeleton className="h-64 w-full max-w-2xl" />
    </div>
  );
}
