"use client";

import {
  BanIcon,
  CircleCheckIcon,
  HourglassIcon,
  LinkIcon,
  type LucideIcon,
} from "lucide-react";
import { useId, useRef, useState, type RefObject } from "react";
import { DateTime } from "@/components/date-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  NewOrderLinkAnswer,
  OrderLink,
  PurchaseOrderView,
} from "@/modules/purchasing/purchase-order";
import {
  OrderActionButton,
  type OrderActionContext,
} from "./order-action-button";

const STATES: Record<
  OrderLink["state"],
  { icon: LucideIcon; label: string; text: string }
> = {
  active: { icon: LinkIcon, label: "Active", text: "Works until" },
  expired: { icon: HourglassIcon, label: "Expired", text: "Stopped working on" },
  cancelled: {
    icon: BanIcon,
    label: "Cancelled",
    text: "No longer works. It would have ended on",
  },
  answered: {
    icon: CircleCheckIcon,
    label: "Answered",
    text: "Shows the supplier their answer until",
  },
};

interface SupplierLinkProps {
  context: OrderActionContext;
  /** From the last answer, because the server does not know the address any more. */
  newLink: NewOrderLinkAnswer | null;
  onCreated: (answer: NewOrderLinkAnswer) => void;
  onCancelled: (order: PurchaseOrderView) => void;
}

export function SupplierLink({
  context,
  newLink,
  onCreated,
  onCancelled,
}: SupplierLinkProps) {
  const addressRef = useRef<HTMLInputElement>(null);
  const { link, number, actions } = context.order;
  const canCreate = actions.includes("create_link");
  if (!link && !canCreate) return null;

  const isActive = link?.state === "active";
  const isShown = isActive && newLink?.expiresAt === link.expiresAt;
  const createLabel = link ? "Create new link" : "Create supplier link";

  return (
    <section
      aria-label="Supplier link"
      className="flex flex-col items-start gap-3 rounded-lg border p-3 text-sm"
    >
      <h2 className="font-medium">Supplier link</h2>
      {link && <LinkState link={link} />}
      {isShown && (
        <LinkAddress key={newLink.url} url={newLink.url} inputRef={addressRef} />
      )}
      {isActive && !isShown && canCreate && (
        <p className="text-muted-foreground">
          The address was shown once, when the link was created. If it is lost,
          create a new link.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {canCreate && (
          <OrderActionButton<NewOrderLinkAnswer>
            context={context}
            path="link"
            failedTitle="No link was created"
            variant={link ? "outline" : "default"}
            onDone={onCreated}
            onFocusResult={() => addressRef.current?.focus()}
            texts={{
              label: createLabel,
              title: `${createLabel} for ${number}?`,
              description: `Everybody who has the link can read this order and answer it once, for 7 days. StockDesk does not send the link. Copy it and send it to the supplier yourself.${
                isActive ? " The link from before stops working at once." : ""
              }`,
              confirmLabel: "Create link",
              pendingLabel: "Creating...",
              dismissLabel: "Go back",
            }}
          />
        )}
        {actions.includes("cancel_link") && (
          <OrderActionButton
            context={context}
            path="link"
            method="DELETE"
            failedTitle="The link was not cancelled"
            variant="outline"
            onDone={onCancelled}
            texts={{
              label: "Cancel link",
              title: "Cancel the supplier link?",
              description: canCreate
                ? "The supplier can no longer open or answer the order with it. The order stays sent, and you can create a new link."
                : "Nobody can open the order with it any more. The answer of the supplier stays.",
              confirmLabel: "Cancel link",
              pendingLabel: "Cancelling...",
              dismissLabel: "Keep link",
            }}
          />
        )}
      </div>
    </section>
  );
}

function LinkState({ link }: { link: OrderLink }) {
  const { icon: Icon, label, text } = STATES[link.state];

  return (
    <p className="flex flex-wrap items-center gap-2">
      <Badge variant="outline">
        <Icon aria-hidden="true" />
        {label}
      </Badge>
      <span className="text-muted-foreground tabular-nums">
        {text} <DateTime iso={link.expiresAt} />.
      </span>
    </p>
  );
}

interface LinkAddressProps {
  url: string;
  inputRef: RefObject<HTMLInputElement | null>;
}

function LinkAddress({ url, inputRef }: LinkAddressProps) {
  const id = useId();
  const [copyResult, setCopyResult] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyResult("Copied.");
    } catch {
      setCopyResult("Could not copy. Copy the selected address yourself.");
      inputRef.current?.focus();
    }
  }

  return (
    <div className="flex w-full max-w-xl flex-col gap-1.5">
      <Label htmlFor={id}>Address for the supplier</Label>
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          id={id}
          readOnly
          autoComplete="off"
          aria-describedby={`${id}-hint`}
          value={url}
          onFocus={({ currentTarget }) => currentTarget.select()}
        />
        <Button onClick={() => void copy()}>Copy</Button>
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Copy it now, because it is not shown again. StockDesk does not send it.
        Send it to the supplier yourself.
      </p>
      <p role="status" className="text-xs empty:hidden">
        {copyResult}
      </p>
    </div>
  );
}
