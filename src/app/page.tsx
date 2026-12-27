import type { Metadata } from "next";
import { Suspense } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import { requirePageSession } from "@/lib/session";

export const metadata: Metadata = { title: "Home" };

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">StockDesk</h1>
      <Suspense
        fallback={
          <p role="status" className="text-muted-foreground">
            Loading your account...
          </p>
        }
      >
        <Account />
      </Suspense>
    </main>
  );
}

async function Account() {
  const { user } = await requirePageSession();

  return (
    <div className="flex items-center justify-between gap-4">
      <p>
        Signed in as {user.name} ({user.role})
      </p>
      <SignOutButton />
    </div>
  );
}
