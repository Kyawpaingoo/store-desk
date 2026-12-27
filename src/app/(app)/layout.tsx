import Link from "next/link";
import { Suspense } from "react";
import { MainNav } from "@/components/main-nav";
import { QueryProvider } from "@/components/query-provider";
import { SignOutButton } from "@/components/sign-out-button";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageSession } from "@/lib/session";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-12 shrink-0 items-center gap-6 border-b px-4">
        <Link href="/" className="font-semibold tracking-tight">
          StockDesk
        </Link>
        <MainNav />
        <div className="ml-auto">
          <Suspense fallback={<Skeleton className="h-8 w-56" />}>
            <Account />
          </Suspense>
        </div>
      </header>
      <QueryProvider>{children}</QueryProvider>
    </div>
  );
}

async function Account() {
  const { user } = await requirePageSession();

  return (
    <div className="flex items-center gap-3">
      <p className="max-w-64 truncate text-sm text-muted-foreground">
        <span className="sr-only">Signed in as </span>
        {user.name} ({user.role})
      </p>
      <SignOutButton />
    </div>
  );
}
