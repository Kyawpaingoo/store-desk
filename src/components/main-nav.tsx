"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  { href: "/", label: "Stock", managerOnly: false },
  { href: "/batches", label: "Saves", managerOnly: false },
  { href: "/activity", label: "Activity", managerOnly: false },
  { href: "/settings", label: "Settings", managerOnly: true },
] as const;

export function MainNav({ isManager }: { isManager: boolean }) {
  return <NavLinks isManager={isManager} pathname={usePathname()} />;
}

interface NavLinksProps {
  isManager?: boolean;
  /** Null while the page is still loading. */
  pathname?: string | null;
}

export function NavLinks({ isManager = false, pathname = null }: NavLinksProps) {
  const pages = PAGES.filter((page) => isManager || !page.managerOnly);

  return (
    <nav aria-label="Main">
      <ul className="flex items-center gap-1 text-sm">
        {pages.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={isOpen(href, pathname) ? "page" : undefined}
              className="rounded-md px-2.5 py-1.5 text-muted-foreground hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function isOpen(href: string, pathname: string | null) {
  if (pathname === null) return false;
  return pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
}
