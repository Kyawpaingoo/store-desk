import type { PurchaseOrderStatus, Role } from "@/db/generated/enums";

export const PURCHASE_ORDER_ACTIONS = [
  "edit",
  "submit",
  "approve",
  "reject",
  "receive",
  "cancel",
  "create_link",
  "cancel_link",
] as const;

export type PurchaseOrderAction = (typeof PURCHASE_ORDER_ACTIONS)[number];

/** A supplier replies through a link, without an account. */
type SupplierStep = "accept" | "decline";

interface OrderRule {
  from: PurchaseOrderStatus[];
  /** Left out when the status stays the same. */
  to?: PurchaseOrderStatus;
  who: "anyone" | "manager" | "manager_not_creator" | "supplier";
}

/** The only place that decides which status can follow another one, and who may do it. */
export const ORDER_RULES: Record<PurchaseOrderAction | SupplierStep, OrderRule> = {
  edit: { from: ["draft"], to: "draft", who: "anyone" },
  submit: { from: ["draft"], to: "submitted", who: "anyone" },
  approve: { from: ["submitted"], to: "approved", who: "manager_not_creator" },
  reject: { from: ["submitted"], to: "draft", who: "manager_not_creator" },
  create_link: { from: ["approved", "sent"], to: "sent", who: "manager" },
  cancel_link: { from: ["sent", "accepted", "declined", "received"], who: "manager" },
  accept: { from: ["sent"], to: "accepted", who: "supplier" },
  decline: { from: ["sent"], to: "declined", who: "supplier" },
  receive: { from: ["accepted"], to: "received", who: "anyone" },
  cancel: {
    from: ["draft", "submitted", "approved", "sent"],
    to: "cancelled",
    who: "manager",
  },
};

interface OrderState {
  status: PurchaseOrderStatus;
  createdById: string;
}

export type OrderRefusal = "not_manager" | "own_order" | "wrong_status";

/** Null when the user may do it now. */
export function findRefusal(
  action: PurchaseOrderAction,
  { status, createdById }: OrderState,
  user: { id: string; role: Role },
): OrderRefusal | null {
  const { from, who } = ORDER_RULES[action];
  if (who !== "anyone" && user.role !== "manager") return "not_manager";
  if (who === "manager_not_creator" && user.id === createdById) return "own_order";
  return from.includes(status) ? null : "wrong_status";
}

export function allowedActions(
  order: OrderState & { canOpenLink: boolean },
  user: { id: string; role: Role },
): PurchaseOrderAction[] {
  return PURCHASE_ORDER_ACTIONS.filter(
    (action) =>
      findRefusal(action, order, user) === null &&
      (action !== "cancel_link" || order.canOpenLink),
  );
}
