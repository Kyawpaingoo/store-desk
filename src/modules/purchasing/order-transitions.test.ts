import { describe, expect, test } from "vitest";
import { PurchaseOrderStatus } from "@/db/generated/enums";
import {
  allowedActions,
  findRefusal,
  ORDER_RULES,
  PURCHASE_ORDER_ACTIONS,
  type PurchaseOrderAction,
} from "./order-transitions";

const STATUSES = Object.values(PurchaseOrderStatus);
const CREATOR = "creator";
const staff = { id: "staff", role: "staff" } as const;
const manager = { id: "manager", role: "manager" } as const;

/** Spec 7.1, written out again: the statuses each action may start from, and where it leads. */
const SPEC: Record<keyof typeof ORDER_RULES, [string[], string?]> = {
  edit: [["draft"], "draft"],
  submit: [["draft"], "submitted"],
  approve: [["submitted"], "approved"],
  reject: [["submitted"], "draft"],
  create_link: [["approved", "sent"], "sent"],
  cancel_link: [["sent", "accepted", "declined", "received"], undefined],
  accept: [["sent"], "accepted"],
  decline: [["sent"], "declined"],
  receive: [["accepted"], "received"],
  cancel: [["draft", "submitted", "approved", "sent"], "cancelled"],
};

test("the rules are those of the spec", () => {
  expect(
    Object.fromEntries(
      Object.entries(ORDER_RULES).map(([action, { from, to }]) => [action, [from, to]]),
    ),
  ).toEqual(SPEC);
});

describe.each(PURCHASE_ORDER_ACTIONS)("%s", (action) => {
  test.each(STATUSES)("from %s", (status) => {
    const allowed = SPEC[action][0].includes(status);
    expect(findRefusal(action, { status, createdById: CREATOR }, manager)).toBe(
      allowed ? null : "wrong_status",
    );
  });
});

const MANAGER_ONLY: PurchaseOrderAction[] = [
  "approve", "reject", "cancel", "create_link", "cancel_link",
];

test.each(STATUSES)("staff never get a manager's action, from %s", (status) => {
  for (const action of PURCHASE_ORDER_ACTIONS) {
    const refusal = findRefusal(action, { status, createdById: CREATOR }, staff);
    expect(refusal === "not_manager").toBe(MANAGER_ONLY.includes(action));
  }
});

test("a manager cannot decide on their own order, but can do the rest", () => {
  const own = { status: "submitted", createdById: manager.id } as const;
  expect(findRefusal("approve", own, manager)).toBe("own_order");
  expect(findRefusal("reject", own, manager)).toBe("own_order");
  expect(findRefusal("cancel", own, manager)).toBeNull();
});

test("the actions that a user sees", () => {
  const actions = (status: PurchaseOrderStatus, user: typeof staff | typeof manager, canOpenLink = false) =>
    allowedActions({ status, createdById: CREATOR, canOpenLink }, user);
  expect(actions("draft", staff)).toEqual(["edit", "submit"]);
  expect(actions("submitted", staff)).toEqual([]);
  expect(actions("submitted", manager)).toEqual(["approve", "reject", "cancel"]);
  expect(actions("sent", manager, true)).toEqual(["cancel", "create_link", "cancel_link"]);
  expect(actions("sent", manager)).toEqual(["cancel", "create_link"]);
  expect(actions("accepted", staff, true)).toEqual(["receive"]);
  expect(actions("accepted", manager, true)).toEqual(["receive", "cancel_link"]);
  expect(actions("declined", manager, true)).toEqual(["cancel_link"]);
  for (const status of ["declined", "received", "cancelled"] as const) {
    expect(actions(status, manager)).toEqual([]);
  }
});
