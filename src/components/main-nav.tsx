"use client";

import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

const PAGES = [
  { href: "/", label: "Stock", managerOnly: false },
  { href: "/batches", label: "Saves", managerOnly: false },
  { href: "/reorder", label: "Reorder", managerOnly: false },
  { href: "/orders", label: "Orders", managerOnly: false },
  { href: "/suppliers", label: "Suppliers", managerOnly: false },
  { href: "/activity", label: "Activity", managerOnly: false },
  { href: "/settings", label: "Settings", managerOnly: true },
] as const;

export function MainNav({ isManager }: { isManager: boolean }) {
  const pathname = usePathname();

  return (
    <>
      <NavLinks
        className="max-lg:hidden"
        isManager={isManager}
        pathname={pathname}
      />
      <NavMenu isManager={isManager} pathname={pathname} />
    </>
  );
}

interface NavLinksProps {
  isManager?: boolean;
  /** Null while the page is still loading. */
  pathname?: string | null;
  className?: string;
  onFollow?: () => void;
}

/** The links do not fit beside the account on a small screen, so they open from a button there. */
function NavMenu({ isManager, pathname = null }: NavLinksProps) {
  const [isOpen, setIsOpen] = useState(false);
  const page = PAGES.find(({ href }) => isPageOpen(href, pathname));

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" className="lg:hidden">
          <span className="sr-only">Menu, open page: </span>
          {page?.label ?? "Menu"}
          <ChevronDownIcon aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label="Menu"
        className="w-48 p-1.5 lg:hidden"
      >
        <NavLinks
          className="*:flex-col *:items-stretch"
          isManager={isManager}
          pathname={pathname}
          onFollow={() => setIsOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

export function NavLinks({
  isManager = false,
  pathname = null,
  className,
  onFollow,
}: NavLinksProps) {
  const pages = PAGES.filter((page) => isManager || !page.managerOnly);

  return (
    <nav aria-label="Main" className={className}>
      <ul className="flex items-center gap-1 text-sm">
        {pages.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={isPageOpen(href, pathname) ? "page" : undefined}
              onClick={onFollow}
              className="block rounded-md px-2.5 py-1.5 text-muted-foreground hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function isPageOpen(href: string, pathname: string | null) {
  if (pathname === null) return false;
  return pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
}
