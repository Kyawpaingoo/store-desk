"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { DateTime } from "@/components/date-time";
import { TextField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { useUnsavedWarning } from "@/hooks/use-unsaved-warning";
import { useWrite } from "@/hooks/use-write";
import type {
  NewOrderLinkAnswer,
  PurchaseOrderView,
} from "@/modules/purchasing/purchase-order";
import { nextStepText, type Viewer } from "./next-step";
import { OrderActions } from "./order-actions";
import {
  newestOrder,
  NO_EDITS,
  readDraft,
  savedAmounts,
  type OrderEdits,
} from "./order-draft";
import { describeOrderError } from "./order-error";
import { OrderError } from "./order-error-message";
import { OrderHistory, OrderReturned } from "./order-history";
import { OrderLines } from "./order-lines";
import { OrderStatusBadge } from "./order-status-badge";
import { OrderTotals } from "./order-totals";
import { SupplierLink } from "./supplier-link";

interface OrderScreenProps {
  initial: PurchaseOrderView;
  viewer: Viewer;
}

export function OrderScreen({ initial, viewer }: OrderScreenProps) {
  const router = useRouter();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [answer, setAnswer] = useState<PurchaseOrderView | null>(null);
  const [newLink, setNewLink] = useState<NewOrderLinkAnswer | null>(null);
  const [edits, setEdits] = useState<OrderEdits>(NO_EDITS);
  const order = newestOrder(initial, answer);
  const canEdit = order.actions.includes("edit");
  const save = useWrite<PurchaseOrderView>({
    url: `/api/purchase-orders/${order.id}`,
    method: "PATCH",
  });

  const draft = readDraft(order, edits);
  const hasEdits = canEdit && draft.hasEdits;
  const amounts = hasEdits ? draft.amounts : savedAmounts(order);
  const canSave = hasEdits && draft.amounts !== null && !save.isPending;
  useUnsavedWarning(hasEdits);

  const focusHeading = () => headingRef.current?.focus();

  function edit(change: (current: OrderEdits) => Partial<OrderEdits>) {
    setEdits((current) => ({ ...current, ...change(current) }));
  }

  const hasActions = order.actions.some(
    (action) => action !== "create_link" && action !== "cancel_link",
  );
  const nextStep = nextStepText(order, viewer);
  const actionContext = {
    order,
    canAct: !hasEdits && !save.isPending,
    onReload: reload,
    onFocusOrder: focusHeading,
  };

  function showAnswer(newer: PurchaseOrderView) {
    setAnswer(newer);
    setEdits(NO_EDITS);
  }

  function saveChanges() {
    if (!canSave) return;
    save.send(draft.body, {
      onSuccess: (newer) => {
        // The pressed button is about to disappear.
        focusHeading();
        showAnswer(newer);
      },
    });
  }

  function reload() {
    save.clearError();
    focusHeading();
    router.refresh();
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold tracking-tight outline-offset-4 outline-foreground focus-visible:outline-2"
        >
          {order.number}
        </h1>
        <OrderStatusBadge status={order.status} />
        <Button asChild variant="ghost" className="ml-auto">
          <Link href="/orders">All orders</Link>
        </Button>
      </div>
      <div className="text-sm text-muted-foreground tabular-nums">
        <p>
          <Link
            href={`/suppliers/${order.supplierId}`}
            className="text-foreground underline underline-offset-4"
          >
            {order.supplierName}
          </Link>
          , in {order.currency}
        </p>
        <p>
          Created <DateTime iso={order.createdAt} /> by {order.createdBy}
          {order.submittedAt && (
            <>
              . Submitted <DateTime iso={order.submittedAt} />
            </>
          )}
        </p>
      </div>
      <OrderReturned order={order} />
      {nextStep && (
        <p className="text-sm">
          {nextStep}
          {(order.status === "accepted" || order.status === "received") && (
            <>
              {" "}
              <Link href="/" className="underline underline-offset-4">
                Open the stock grid
              </Link>
            </>
          )}
        </p>
      )}

      <OrderLines
        lines={canEdit ? draft.lines : order.lines}
        amounts={amounts}
        editing={
          canEdit
            ? {
                quantityText: draft.quantityText,
                errorOf: ({ id }) => draft.lineErrors[id],
                isSaving: save.isPending,
                onType: (lineId, text) =>
                  edit(({ quantities }) => ({
                    quantities: { ...quantities, [lineId]: text },
                  })),
                onRemove: (lineId) => {
                  if (save.isPending) return;
                  // The pressed button is about to disappear.
                  focusHeading();
                  edit(({ removed }) => ({ removed: [...removed, lineId] }));
                },
              }
            : null
        }
      />

      <div className="flex flex-wrap items-start justify-between gap-6">
        {canEdit && (
          <div className="grid w-full max-w-sm grid-cols-2 gap-3">
            <TextField
              label={`Freight in ${order.currency}`}
              inputMode="decimal"
              className="tabular-nums"
              hint="Shared over the lines by value."
              readOnly={save.isPending}
              value={draft.freight}
              onChange={({ target }) => edit(() => ({ freight: target.value }))}
              error={draft.errors.freight}
            />
            <TextField
              label="Duty in percent"
              inputMode="decimal"
              className="tabular-nums"
              hint="Of each line total, without freight."
              readOnly={save.isPending}
              value={draft.dutyPercent}
              onChange={({ target }) =>
                edit(() => ({ dutyPercent: target.value }))
              }
              error={draft.errors.dutyPercent}
            />
          </div>
        )}
        <OrderTotals
          currency={order.currency}
          status={order.status}
          dutyPercent={amounts && (canEdit ? draft.dutyPercent.trim() : order.dutyPercent)}
          amounts={amounts}
          converted={order.converted}
        />
      </div>

      {save.error && (
        <OrderError
          message={describeOrderError(save.error, "Not saved")}
          reloadLabel="Load the latest version"
          onReload={reload}
        />
      )}
      {hasActions && (
        <section
          aria-label="Order actions"
          className="flex flex-wrap items-center gap-2 text-sm"
        >
          {hasEdits && (
            <>
              <Button
                aria-disabled={!canSave}
                className="aria-disabled:cursor-default aria-disabled:opacity-50"
                onClick={saveChanges}
              >
                {save.isPending ? "Saving..." : "Save changes"}
              </Button>
              <Button
                variant="outline"
                aria-disabled={save.isPending}
                onClick={() => {
                  if (save.isPending) return;
                  focusHeading();
                  save.clearError();
                  setEdits(NO_EDITS);
                }}
              >
                Discard changes
              </Button>
            </>
          )}
          <OrderActions context={actionContext} onDone={showAnswer} />
          <p role="status" className="text-muted-foreground">
            {hasEdits &&
              (draft.amounts
                ? "These changes are not saved. Save or discard them first."
                : "Correct the marked values, then save.")}
          </p>
        </section>
      )}
      <SupplierLink
        context={actionContext}
        newLink={newLink}
        onCreated={(created) => {
          setNewLink(created);
          showAnswer(created.order);
        }}
        onCancelled={showAnswer}
      />
      <OrderHistory order={order} />
    </>
  );
}
