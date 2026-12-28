import type { PurchaseOrderView } from "@/modules/purchasing/purchase-order";
import {
  OrderActionButton,
  type OrderActionContext,
} from "./order-action-button";

interface OrderActionsProps {
  context: OrderActionContext;
  onDone: (order: PurchaseOrderView) => void;
}

/** One button for each action that the server allows. */
export function OrderActions({ context, onDone }: OrderActionsProps) {
  const { number, actions, converted } = context.order;
  const withoutRate = converted
    .filter(({ rate }) => rate === null)
    .map(({ currency }) => currency);
  const can = (action: (typeof actions)[number]) => actions.includes(action);

  return (
    <>
      {can("submit") && (
        <OrderActionButton
          context={context}
          path="submit"
          failedTitle="Not submitted"
          onDone={onDone}
          texts={{
            label: "Submit order",
            title: `Submit ${number}?`,
            description: `This saves the exchange rates of now on the order and locks it. Its lines, freight and duty can no longer be changed.${
              withoutRate.length > 0
                ? ` There is no rate for ${withoutRate.join(" and ")}, so the order will show “No rate” there, even when a manager adds one later.`
                : ""
            }`,
            confirmLabel: "Submit order",
            pendingLabel: "Submitting...",
            dismissLabel: "Keep as draft",
          }}
        />
      )}
      {can("approve") && (
        <OrderActionButton
          context={context}
          path="approve"
          failedTitle="Not approved"
          note={{ label: "Note (optional)", isRequired: false }}
          onDone={onDone}
          texts={{
            label: "Approve",
            title: `Approve ${number}?`,
            description:
              "Its quantities then count as on order. The next step is a link for the supplier.",
            confirmLabel: "Approve order",
            pendingLabel: "Approving...",
            dismissLabel: "Go back",
          }}
        />
      )}
      {can("reject") && (
        <OrderActionButton
          context={context}
          path="reject"
          failedTitle="Not rejected"
          variant="outline"
          note={{ label: "Reason", isRequired: true }}
          onDone={onDone}
          texts={{
            label: "Reject",
            title: `Reject ${number}?`,
            description:
              "The order goes back to draft with your reason, so it can be changed and submitted again.",
            confirmLabel: "Reject order",
            pendingLabel: "Rejecting...",
            dismissLabel: "Go back",
          }}
        />
      )}
      {can("receive") && (
        <OrderActionButton
          context={context}
          path="receive"
          failedTitle="Not marked as received"
          onDone={onDone}
          texts={{
            label: "Mark received",
            title: `Mark ${number} as received?`,
            description:
              "This closes the order. It does not change any stock. Enter the counted stock in the stock grid afterwards.",
            confirmLabel: "Mark received",
            pendingLabel: "Saving...",
            dismissLabel: "Go back",
          }}
        />
      )}
      {can("cancel") && (
        <OrderActionButton
          context={context}
          path="cancel"
          failedTitle="Not cancelled"
          variant="outline"
          note={{ label: "Note (optional)", isRequired: false }}
          onDone={onDone}
          texts={{
            label: "Cancel order",
            title: `Cancel ${number}?`,
            description:
              "A cancelled order cannot be opened again. A link that the supplier has stops working.",
            confirmLabel: "Cancel order",
            pendingLabel: "Cancelling...",
            dismissLabel: "Keep order",
          }}
        />
      )}
    </>
  );
}
