"use client";

import { BellIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DateTime } from "@/components/date-time";
import { formatCount } from "@/components/format";
import { RequestError } from "@/components/request";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useNotifications } from "@/hooks/use-notifications";
import type { NotificationView } from "@/modules/activity/notification";
import { notificationPath, notificationText } from "./notification-text";

const MAX_SHOWN = 99;

export function Notifications() {
  const [isOpen, setIsOpen] = useState(false);
  const { list, markRead } = useNotifications();
  const unread = list.data?.unread ?? 0;
  const items = list.data?.items ?? [];

  function follow({ id, read }: NotificationView) {
    setIsOpen(false);
    if (!read) markRead.mutate({ ids: [id] });
  }

  function markAll() {
    if (markRead.isPending) return;
    // One that arrived after this list was loaded stays unread.
    markRead.mutate({
      ids: items.map(({ id }) => id),
      before: items.at(-1)?.createdAt,
    });
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative">
          <BellIcon aria-hidden="true" />
          <span className="sr-only">
            Notifications{unread > 0 && `, ${formatCount(unread)} unread`}
          </span>
          {unread > 0 && (
            <Badge
              aria-hidden="true"
              className="absolute -top-1 -right-1 h-4 min-w-4 px-1 text-[0.625rem] tabular-nums"
            >
              {unread > MAX_SHOWN ? `${MAX_SHOWN}+` : unread}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        aria-label="Notifications"
        className="max-h-[min(28rem,calc(100dvh-4rem))] w-88 max-w-[calc(100vw-1rem)] gap-0 overflow-y-auto p-0"
      >
        <div className="flex min-h-11 items-center justify-between gap-2 border-b px-3 py-1.5">
          <h2 className="font-medium">Notifications</h2>
          {unread > 0 && (
            <Button
              variant="ghost"
              size="sm"
              aria-disabled={markRead.isPending}
              onClick={markAll}
            >
              Mark all as read
            </Button>
          )}
        </div>
        {markRead.error && (
          <p role="alert" className="border-b px-3 py-2 text-destructive">
            Could not mark as read. Check your connection and try again.
          </p>
        )}
        {list.error && (
          <LoadError
            error={list.error}
            hasOldList={list.data !== undefined}
            onRetry={() => void list.refetch()}
          />
        )}
        {list.isPending && (
          <p role="status" className="px-3 py-4 text-muted-foreground">
            Loading notifications...
          </p>
        )}
        {list.data && items.length === 0 && (
          <p className="px-3 py-4 text-muted-foreground">
            No notifications yet. You are told here when an order needs you or
            has news.
          </p>
        )}
        {items.length > 0 && (
          <ul className="divide-y">
            {items.map((item) => (
              <li key={item.id}>
                <Item item={item} onFollow={() => follow(item)} />
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

interface ItemProps {
  item: NotificationView;
  onFollow: () => void;
}

function Item({ item, onFollow }: ItemProps) {
  const path = notificationPath(item);
  const content = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className={`wrap-anywhere ${item.read ? "" : "font-medium"}`}>
          {notificationText(item)}
        </span>
        {!item.read && <Badge variant="outline">New</Badge>}
      </span>
      {item.note && (
        <span className="line-clamp-2 wrap-anywhere text-muted-foreground">
          {item.note}
        </span>
      )}
      <span className="block text-xs text-muted-foreground tabular-nums">
        <DateTime iso={item.createdAt} />
      </span>
    </>
  );

  if (!path) return <div className="px-3 py-2">{content}</div>;
  return (
    <Link
      href={path}
      onClick={onFollow}
      className="block px-3 py-2 outline-offset-[-2px] outline-foreground hover:bg-muted focus-visible:outline-2"
    >
      {content}
    </Link>
  );
}

interface LoadErrorProps {
  error: Error;
  hasOldList: boolean;
  onRetry: () => void;
}

function LoadError({ error, hasOldList, onRetry }: LoadErrorProps) {
  const isSignedOut = error instanceof RequestError && error.status === 401;

  return (
    <div className="flex flex-col items-start gap-2 border-b px-3 py-3">
      <p>
        {isSignedOut
          ? "Your session has ended. Sign in again to see your notifications."
          : `Could not load the notifications. ${
              hasOldList ? "This list can be old. " : ""
            }StockDesk tries again every 30 seconds.`}
      </p>
      {isSignedOut ? (
        <Button variant="outline" size="sm" asChild>
          <a href="/sign-in" target="_blank" rel="noreferrer">
            Sign in in a new tab
          </a>
        </Button>
      ) : (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
