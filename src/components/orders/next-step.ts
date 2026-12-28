import type { PurchaseOrderView } from "@/modules/purchasing/purchase-order";

export interface Viewer {
  isManager: boolean;
  isCreator: boolean;
}

/** What has to happen next, and who does it. Null when the page says it already, or nothing is left. */
export function nextStepText(
  { status, actions }: Pick<PurchaseOrderView, "status" | "actions">,
  { isManager, isCreator }: Viewer,
): string | null {
  switch (status) {
    case "submitted":
      if (actions.includes("approve")) {
        return "Check the order, then approve or reject it.";
      }
      return isManager && isCreator
        ? "You created this order. Another manager must approve it."
        : "A manager must approve this order.";
    case "approved":
      return actions.includes("create_link")
        ? "Create a supplier link and send it to the supplier."
        : "A manager sends this order to the supplier next.";
    case "sent":
      return "The supplier has not answered yet.";
    case "accepted":
      return "Mark the order as received when the delivery is here. Then enter the counted stock in the stock grid.";
    case "received":
      return "This order is closed. Enter the counted stock in the stock grid.";
    case "draft":
    case "declined":
    case "cancelled":
      return null;
  }
}
