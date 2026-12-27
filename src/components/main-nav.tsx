"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  { href: "/", label: "Stock", managerOnly: false },
  { href: "/settings", label: "Settings", managerOnly: true },
] as const;

export function MainNav({ isManager = false }: { isManager?: boolean }) {
  const pathname = usePathname();
  const pages = PAGES.filter((page) => isManager || !page.managerOnly);

  return (
    <nav aria-label="Main">
      <ul className="flex items-center gap-1 text-sm">
        {pages.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={pathname === href ? "page" : undefined}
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
