"use client";

import { useRef } from "react";
import { DateTime } from "@/components/date-time";
import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLinkToken } from "@/hooks/use-link-token";
import { useSupplierOrder } from "@/hooks/use-supplier-order";
import type {
  SupplierOrderView,
  SupplierReplyBody,
} from "@/modules/purchasing/supplier-order";
import { ReplyButton } from "./reply-button";
import {
  describeSupplierError,
  INVALID_LINK,
  isInvalidLink,
} from "./supplier-error";
import { SupplierLines } from "./supplier-lines";
import { SupplierReplied } from "./supplier-replied";

export function SupplierScreen() {
  const token = useLinkToken();
  if (token === null) return <Loading />;
  return <LinkedOrder key={token} token={token} />;
}

function LinkedOrder({ token }: { token: string }) {
  const { order, reply } = useSupplierOrder(token);

  if (token === "" || isInvalidLink(reply.error)) {
    return <Failure {...INVALID_LINK} />;
  }
  if (order.data) {
    const sent = reply.variables?.decision;
    return (
      <Order
        order={order.data}
        token={token}
        reply={reply}
        isLate={reply.isSuccess && sent !== order.data.reply?.decision}
      />
    );
  }
  if (order.error && !order.isFetching) {
    return (
      <Failure
        {...describeSupplierError(order.error, false)}
        onRetry={() => void order.refetch()}
      />
    );
  }
  return <Loading />;
}

interface OrderProps {
  order: SupplierOrderView;
  token: string;
  reply: ReturnType<typeof useSupplierOrder>["reply"];
  /** True when the order already had another answer. */
  isLate: boolean;
}

function Order({ order, token, reply, isLate }: OrderProps) {
  const repliedRef = useRef<HTMLElement>(null);
  const { number, supplierName, createdAt, expiresAt } = order;

  const send = (body: SupplierReplyBody, onSent: () => void) =>
    reply.mutate(body, { onSuccess: onSent });
  const shared = {
    token,
    number,
    isPending: reply.isPending,
    error: reply.error && describeSupplierError(reply.error, true),
    onOpen: reply.reset,
    onSend: send,
    onFocusReply: () => repliedRef.current?.focus(),
  };

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold tracking-tight">
          Purchase order {number}
        </h1>
        <p className="text-sm wrap-anywhere text-muted-foreground tabular-nums">
          For {supplierName}. Created <DateTime iso={createdAt} />.
        </p>
      </div>
      {order.reply && (
        <SupplierReplied ref={repliedRef} reply={order.reply} isLate={isLate} />
      )}
      <SupplierLines order={order} />
      {!order.reply && (
        <section aria-label="Your answer" className="flex flex-col gap-3 text-sm">
          <p className="text-muted-foreground tabular-nums">
            You can answer once, until <DateTime iso={expiresAt} />.
          </p>
          <div className="flex flex-wrap gap-2">
            <ReplyButton {...shared} decision="accepted" />
            <ReplyButton {...shared} decision="declined" />
          </div>
        </section>
      )}
    </>
  );
}

interface FailureProps {
  title: string;
  text: string;
  canRetry: boolean;
  onRetry?: () => void;
}

function Failure({ title, text, canRetry, onRetry }: FailureProps) {
  return (
    <>
      <h1 className="text-lg font-semibold tracking-tight">Purchase order</h1>
      <Message title={title} text={text} isError>
        {canRetry && (
          <Button variant="outline" onClick={onRetry}>
            Try again
          </Button>
        )}
      </Message>
    </>
  );
}

function Loading() {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">Loading the order...</span>
      <Skeleton className="h-7 w-56" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
