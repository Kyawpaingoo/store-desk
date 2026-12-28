import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as ACT } from "@/app/api/purchase-orders/[id]/[action]/route";
import { PATCH } from "@/app/api/purchase-orders/[id]/route";
import { POST as SUBMIT } from "@/app/api/purchase-orders/[id]/submit/route";
import { prisma } from "@/db/client";
import type { PurchaseOrderStatus } from "@/db/generated/enums";
import { activityQuerySchema } from "@/modules/activity/activity";
import { getActivityPage } from "@/modules/activity/activity-feed";
import { decidePurchaseOrder } from "@/modules/purchasing/order-decisions";
import type { PurchaseOrderView } from "@/modules/purchasing/purchase-order";
import { getPurchaseOrderFor } from "@/modules/purchasing/purchase-order-read";
import { getReorderPage } from "@/modules/purchasing/reorder-read";
import { createDraft, eventsOf } from "../support/orders";
import { signInAs } from "../support/session";

const APP_URL = "http://localhost:3000";

const { requestHeaders } = vi.hoisted(() => ({
  requestHeaders: { current: new Headers() },
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders.current),
}));

type Session = Awaited<ReturnType<typeof signInAs>>;
type Action = "approve" | "reject" | "receive" | "cancel";
let creator: Session;
let approver: Session;
let staff: Session;

const request = (body: unknown, origin = APP_URL, method = "POST") =>
  new Request(`${APP_URL}/api/test`, {
    method,
    headers: { origin },
    body: JSON.stringify(body),
  });
const act = (id: string, action: Action, body: unknown = { version: 2 }, origin?: string) =>
  ACT(request(body, origin), { params: Promise.resolve({ id, action }) });
const submit = (id: string, version = 1) =>
  SUBMIT(request({ version }), { params: Promise.resolve({ id }) });

async function read(answer: Promise<Response>) {
  const response = await answer;
  expect(response.status).toBe(200);
  return (await response.json()) as PurchaseOrderView;
}

async function errorOf(answer: Promise<Response>) {
  const response = await answer;
  const { error } = (await response.json()) as { error: { code: string } };
  return [response.status, error.code];
}

const as = (session: Session) => {
  requestHeaders.current = session.headers;
};

async function submitted(by = creator) {
  const draft = await createDraft(by.user.id);
  as(by);
  await read(submit(draft.id));
  as(approver);
  return draft;
}

/** Puts an order in a status without going through the steps before it. */
async function orderIn(status: PurchaseOrderStatus) {
  const draft = await createDraft(creator.user.id);
  await prisma.purchaseOrder.update({
    where: { id: draft.id },
    data: {
      status,
      version: 2,
      ...(status !== "draft" && { submittedAt: new Date(), fxSnapshot: {} }),
    },
  });
  return draft;
}

const typesOf = async (id: string) => (await eventsOf(id)).map(({ type }) => type);

beforeAll(async () => {
  creator = await signInAs("manager", "Approvals creator");
  approver = await signInAs("manager", "Approvals approver");
  staff = await signInAs("staff", "Approvals staff");
});
beforeEach(() => as(approver));
afterAll(() => prisma.$disconnect());

test("a manager cannot approve or reject their own order, even by calling the API directly", async () => {
  const { id } = await submitted();
  as(creator);
  expect(await errorOf(act(id, "approve"))).toEqual([403, "OWN_ORDER"]);
  expect(await errorOf(act(id, "reject", { version: 2, note: "No" }))).toEqual([403, "OWN_ORDER"]);
  await expect(
    decidePurchaseOrder(creator.user, id, "approve", { version: 2, note: null }),
  ).rejects.toMatchObject({ code: "OWN_ORDER" });

  expect(await prisma.approval.count({ where: { purchaseOrderId: id } })).toBe(0);
  expect(await getPurchaseOrderFor(creator.user, id)).toMatchObject({
    status: "submitted",
    version: 2,
    actions: ["cancel"],
  });
});

test("two managers approving at the same moment create one approval", async () => {
  const third = await signInAs("manager", "Approvals third");
  const { id } = await submitted();
  const results = await Promise.allSettled(
    [approver, third, approver, third].map(({ user }) =>
      decidePurchaseOrder(user, id, "approve", { version: 2, note: null }),
    ),
  );

  expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  for (const result of results) {
    if (result.status === "rejected") {
      expect(result.reason).toMatchObject({ status: 409, code: "ORDER_STATUS_CHANGED" });
    }
  }
  expect(await prisma.approval.count({ where: { purchaseOrderId: id } })).toBe(1);
  const approvals = (await eventsOf(id)).filter(({ type }) => type === "order_approved");
  expect(approvals).toMatchObject([{ notifications: [{ userId: creator.user.id }] }]);
});

test("approving and rejecting at the same moment gives one result", async () => {
  const { id } = await submitted();
  const answers = await Promise.all([
    act(id, "approve"),
    act(id, "reject", { version: 2, note: "Too many" }),
  ]);
  expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 409]);
  const order = await getPurchaseOrderFor(approver.user, id);
  expect(order?.decisions).toHaveLength(1);
  expect(order?.status).toBe(
    order?.decisions[0].decision === "approved" ? "approved" : "draft",
  );
  expect(await typesOf(id)).toHaveLength(2);
});

test("a rejected order is a draft without rates, and can be submitted again", async () => {
  const { id } = await submitted();
  const rejected = await read(act(id, "reject", { version: 2, note: " Too many " }));
  expect(rejected).toMatchObject({
    status: "draft",
    version: 3,
    submittedAt: null,
    actions: ["edit", "submit", "cancel"],
    decisions: [{ decision: "rejected", by: "Approvals approver", note: "Too many" }],
  });
  expect(
    await prisma.purchaseOrder.findUnique({ where: { id }, select: { fxSnapshot: true } }),
  ).toEqual({ fxSnapshot: null });

  as(creator);
  await read(submit(id, 3));
  as(approver);
  const approved = await read(act(id, "approve", { version: 4, note: "Fine" }));
  expect(approved.decisions.map(({ decision, note }) => [decision, note])).toEqual([
    ["approved", "Fine"],
    ["rejected", "Too many"],
  ]);
  expect(await typesOf(id)).toEqual([
    "order_submitted", "order_rejected", "order_submitted", "order_approved",
  ]);
});

test("a rejection needs a reason", async () => {
  const { id } = await submitted();
  for (const note of [undefined, "", "  ", "x".repeat(501), "a\0"]) {
    expect(await errorOf(act(id, "reject", { version: 2, note }))).toEqual([400, "INVALID_INPUT"]);
  }
  expect(await typesOf(id)).toEqual(["order_submitted"]);
});

describe("every other change", () => {
  const ALLOWED: Record<Action, PurchaseOrderStatus[]> = {
    approve: ["submitted"],
    reject: ["submitted"],
    receive: ["accepted"],
    cancel: ["draft", "submitted", "approved", "sent"],
  };
  const ALL: PurchaseOrderStatus[] = [
    "draft", "submitted", "approved", "sent", "accepted", "declined", "received", "cancelled",
  ];

  test.each(Object.keys(ALLOWED) as Action[])("%s is refused with 409", async (action) => {
    for (const status of ALL) {
      const { id } = await orderIn(status);
      const response = await act(id, action, { version: 2, note: "Because" });
      const allowed = ALLOWED[action].includes(status);
      expect([status, response.status]).toEqual([status, allowed ? 200 : 409]);
      expect(await eventsOf(id)).toHaveLength(allowed ? 1 : 0);
    }
  });

  test("an old version is refused", async () => {
    const { id } = await submitted();
    expect(await errorOf(act(id, "approve", { version: 1 }))).toEqual([
      409, "ORDER_VERSION_CHANGED",
    ]);
  });

  test("an order that is not a draft cannot be edited", async () => {
    const { id } = await submitted();
    const body = { version: 2, freight: "1", dutyPercent: "0", lines: [{ id: randomUUID(), quantity: 1 }] };
    expect(
      await errorOf(PATCH(request(body, APP_URL, "PATCH"), { params: Promise.resolve({ id }) })),
    ).toEqual([409, "ORDER_NOT_DRAFT"]);
  });
});

describe("access", () => {
  test("staff can receive an order, and nothing else here", async () => {
    const { id } = await submitted();
    as(staff);
    for (const action of ["approve", "reject", "cancel"] as const) {
      const body = { version: 2, note: "Because" };
      expect(await errorOf(act(id, action, body))).toEqual([403, "FORBIDDEN"]);
      await expect(
        decidePurchaseOrder(staff.user, id, action, body),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    const accepted = await orderIn("accepted");
    expect(await read(act(accepted.id, "receive"))).toMatchObject({
      status: "received",
      actions: [],
    });
  });

  test("no session, another origin and unknown values are refused", async () => {
    const { id } = await submitted();
    expect(await errorOf(act(id, "approve", { version: 2 }, "https://evil.example"))).toEqual([
      403, "INVALID_ORIGIN",
    ]);
    expect(await errorOf(act(randomUUID(), "approve"))).toEqual([404, "ORDER_NOT_FOUND"]);
    expect(await errorOf(act(id, "accept" as Action))).toEqual([400, "INVALID_INPUT"]);
    requestHeaders.current = new Headers();
    expect(await errorOf(act(id, "approve"))).toEqual([401, "UNAUTHENTICATED"]);
    expect(await typesOf(id)).toEqual(["order_submitted"]);
  });
});

test("an approved order lowers the next suggestion", async () => {
  const { id, variant } = await submitted();
  const row = async () =>
    (await getReorderPage()).rows.find((entry) => entry.variant.id === variant.id);
  expect(await row()).toMatchObject({ onOrder: 0, calculation: { suggested: 144 } });

  await read(act(id, "approve"));
  expect(await row()).toMatchObject({
    onOrder: 120,
    calculation: { stockPosition: 120, suggested: 0 },
  });

  await read(act(id, "cancel", { version: 3 }));
  expect(await row()).toMatchObject({ onOrder: 0, calculation: { suggested: 144 } });
});

test("the warning about open orders follows a rejection and an approval", async () => {
  const { id, number, variant } = await submitted();
  const row = async () =>
    (await getReorderPage()).rows.find((entry) => entry.variant.id === variant.id);
  const open = { id, number, quantity: 120 };
  expect(await row()).toMatchObject({ openOrders: [{ ...open, status: "submitted" }] });

  await read(act(id, "reject", { version: 2, note: "Too many" }));
  expect(await row()).toMatchObject({
    onOrder: 0,
    openOrders: [{ ...open, status: "draft" }],
  });

  await read(submit(id, 3));
  // The approver submitted it, but did not create it.
  await read(act(id, "approve", { version: 4 }));
  expect(await row()).toMatchObject({ onOrder: 120, openOrders: [] });
});

test("the activity feed shows the order and the note", async () => {
  const { id, number } = await submitted();
  await read(act(id, "reject", { version: 2, note: "Too many" }));
  const { entries } = await getActivityPage(
    activityQuerySchema.parse({ by: approver.user.id, type: "order_rejected" }),
  );
  expect(entries[0]).toMatchObject({
    who: "Approvals approver",
    order: { id, number },
    details: { type: "order_rejected", data: { note: "Too many" } },
    batchId: null,
    variant: null,
  });
});
