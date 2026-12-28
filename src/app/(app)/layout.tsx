import Link from "next/link";
import { Suspense } from "react";
import { MainNav, NavLinks } from "@/components/main-nav";
import { Notifications } from "@/components/notifications/notifications";
import { QueryProvider } from "@/components/query-provider";
import { SignOutButton } from "@/components/sign-out-button";
import { StockEditsProvider } from "@/components/stock/stock-edits-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageSession } from "@/lib/session";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <QueryProvider>
      <StockEditsProvider>
        <div className="flex h-dvh flex-col">
          <header className="flex h-12 shrink-0 items-center gap-3 border-b px-3 sm:gap-6 sm:px-4">
            <Link href="/" className="font-semibold tracking-tight">
              StockDesk
            </Link>
            <Suspense fallback={<NavLinks className="max-lg:hidden" />}>
              <Navigation />
            </Suspense>
            <div className="ml-auto flex items-center gap-2 sm:gap-3">
              <Notifications />
              <Suspense fallback={<Skeleton className="h-8 w-20 sm:w-56" />}>
                <Account />
              </Suspense>
            </div>
          </header>
          {children}
        </div>
      </StockEditsProvider>
    </QueryProvider>
  );
}

async function Navigation() {
  const { user } = await requirePageSession();
  return <MainNav isManager={user.role === "manager"} />;
}

async function Account() {
  const { user } = await requirePageSession();

  return (
    <div className="flex items-center gap-3">
      <p className="max-w-64 truncate text-sm text-muted-foreground max-sm:sr-only">
        <span className="sr-only">Signed in as </span>
        {user.name} ({user.role})
      </p>
      <SignOutButton />
    </div>
  );
}
