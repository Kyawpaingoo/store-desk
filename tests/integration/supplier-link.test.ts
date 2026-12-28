import { createHash } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as ACT } from "@/app/api/purchase-orders/[id]/[action]/route";
import { DELETE, POST as CREATE } from "@/app/api/purchase-orders/[id]/link/route";
import { POST as SUBMIT } from "@/app/api/purchase-orders/[id]/submit/route";
import { POST as OPEN } from "@/app/api/supplier/order/route";
import { POST as RESPOND } from "@/app/api/supplier/respond/route";
import { prisma } from "@/db/client";
import { auth } from "@/lib/auth";
import { activityQuerySchema } from "@/modules/activity/activity";
import { getActivityPage } from "@/modules/activity/activity-feed";
import type {
  NewOrderLinkAnswer,
  PurchaseOrderView,
} from "@/modules/purchasing/purchase-order";
import { getPurchaseOrderFor } from "@/modules/purchasing/purchase-order-read";
import {
  cancelSupplierLink,
  createSupplierLink,
} from "@/modules/purchasing/supplier-link";
import type { SupplierOrderView } from "@/modules/purchasing/supplier-order";
import { createDraft, eventsOf, waitForBlocked } from "../support/orders";
import { signInAs } from "../support/session";

const APP_URL = "http://localhost:3000";
const DAY_MS = 86_400_000;

const { requestHeaders } = vi.hoisted(() => ({
  requestHeaders: { current: new Headers() },
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders.current),
}));

type Session = Awaited<ReturnType<typeof signInAs>>;
let creator: Session;
let manager: Session;
let staff: Session;
let logged: unknown[][];

const request = (body: unknown, { origin = APP_URL, ip = "192.0.2.1", method = "POST" } = {}) =>
  new Request(`${APP_URL}/api/test`, {
    method,
    headers: { origin, "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
const context = (id: string) => ({ params: Promise.resolve({ id }) });

const createLink = (id: string, version: number, origin?: string) =>
  CREATE(request({ version }, { origin }), context(id));
const cancelLink = (id: string, version: number, origin?: string) =>
  DELETE(request({ version }, { origin, method: "DELETE" }), context(id));
const act = (id: string, action: "approve" | "cancel" | "receive", version: number) =>
  ACT(request({ version }), { params: Promise.resolve({ id, action }) });

/** The options can give another address, because one address may send 30 requests. */
const open = (token: unknown, options = {}) => OPEN(request({ token }, options));
const accept = (token: unknown, options = {}) =>
  RESPOND(request({ token, decision: "accepted" }, options));
const decline = (token: unknown, reason?: string, options = {}) =>
  RESPOND(request({ token, decision: "declined", reason }, options));

async function read<Body>(answer: Promise<Response>, status = 200) {
  const response = await answer;
  expect(response.status).toBe(status);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return (await response.json()) as Body;
}
const readOrder = (answer: Promise<Response>) => read<SupplierOrderView>(answer);

async function errorOf(answer: Promise<Response>) {
  const response = await answer;
  const { error } = (await response.json()) as { error: { code: string } };
  return [response.status, error.code];
}

async function approved() {
  const draft = await createDraft(creator.user.id);
  requestHeaders.current = creator.headers;
  await read(SUBMIT(request({ version: 1 }), context(draft.id)));
  requestHeaders.current = manager.headers;
  await read(act(draft.id, "approve", 2));
  return draft;
}

const tokenOf = ({ url }: NewOrderLinkAnswer) => url.split("#")[1];

/** The order has version 4. */
async function sent() {
  const draft = await approved();
  const answer = await read<NewOrderLinkAnswer>(createLink(draft.id, 3), 201);
  return { ...draft, answer, token: tokenOf(answer) };
}

async function expectDead(...tokens: unknown[]) {
  const bodies = new Set<string>();
  for (const [index, token] of tokens.entries()) {
    const options = { ip: `198.51.100.${index}` };
    for (const call of [
      open(token, options),
      accept(token, options),
      decline(token, "No", options),
    ]) {
      const response = await call;
      expect(response.status).toBe(404);
      bodies.add(await response.text());
    }
  }
  expect(bodies.size).toBe(1);
  expect([...bodies][0]).toContain("LINK_NOT_VALID");
}

const expire = (id: string) =>
  prisma.supplierLink.updateMany({
    where: { purchaseOrderId: id },
    data: {
      createdAt: new Date(Date.now() - 8 * DAY_MS),
      expiresAt: new Date(Date.now() - 1000),
    },
  });

const stateOf = async (id: string) => {
  const order = await getPurchaseOrderFor(manager.user, id);
  return { status: order?.status, version: order?.version, link: order?.link?.state };
};

beforeAll(async () => {
  creator = await signInAs("staff", "Links creator");
  manager = await signInAs("manager", "Links manager");
  staff = await signInAs("staff", "Links staff");
});
beforeEach(async () => {
  requestHeaders.current = manager.headers;
  await prisma.rateLimit.deleteMany();
  logged = [];
  for (const level of ["info", "warn", "error", "log"] as const) {
    vi.spyOn(console, level).mockImplementation((...line: unknown[]) => {
      logged.push(line);
    });
  }
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => prisma.$disconnect());

describe("a new link", () => {
  test("sends the order, lasts 7 days and is stored as a hash only", async () => {
    const { id, answer, token } = await sent();
    expect(answer.url).toBe(`${APP_URL}/supplier#${token}`);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(answer.order).toMatchObject({
      status: "sent",
      version: 4,
      link: { state: "active", expiresAt: answer.expiresAt },
      actions: ["cancel", "create_link", "cancel_link"],
    });
    const lifetime = Date.parse(answer.expiresAt) - Date.now();
    expect(Math.abs(lifetime - 7 * DAY_MS)).toBeLessThan(60_000);

    const links = await prisma.supplierLink.findMany({ where: { purchaseOrderId: id } });
    expect(links.map(({ tokenHash }) => tokenHash)).toEqual([
      createHash("sha256").update(token).digest("hex"),
    ]);
  });

  test("replaces the old one and keeps the status", async () => {
    const { id, token } = await sent();
    const second = await read<NewOrderLinkAnswer>(createLink(id, 4), 201);
    expect(second.order).toMatchObject({ status: "sent", version: 5 });
    await expectDead(token);
    expect((await readOrder(open(tokenOf(second)))).reply).toBeNull();
    expect((await eventsOf(id)).filter(({ type }) => type === "order_sent")).toHaveLength(1);
  });

  test("of two at the same moment, one is made", async () => {
    const { id } = await approved();
    const answers = await Promise.all([createLink(id, 3), createLink(id, 3)]);
    expect(answers.map(({ status }) => status).toSorted()).toEqual([201, 409]);
    expect(await prisma.supplierLink.count({ where: { purchaseOrderId: id } })).toBe(1);
  });

  test("can replace one that has expired", async () => {
    const { id } = await sent();
    await expire(id);
    expect(await stateOf(id)).toMatchObject({ link: "expired" });
    const { order } = await read<NewOrderLinkAnswer>(createLink(id, 4), 201);
    expect(order.link?.state).toBe("active");
  });

  test("needs a manager, the right origin and an approved order", async () => {
    const { id } = await approved();
    expect(await errorOf(createLink(id, 3, "https://evil.example"))).toEqual([403, "INVALID_ORIGIN"]);
    expect(await errorOf(createLink(id, 2))).toEqual([409, "ORDER_VERSION_CHANGED"]);
    const draft = await createDraft(creator.user.id);
    expect(await errorOf(createLink(draft.id, 1))).toEqual([409, "ORDER_STATUS_CHANGED"]);

    requestHeaders.current = staff.headers;
    expect(await errorOf(createLink(id, 3))).toEqual([403, "FORBIDDEN"]);
    expect(await errorOf(cancelLink(id, 3))).toEqual([403, "FORBIDDEN"]);
    await expect(createSupplierLink(staff.user, id, 3)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(cancelSupplierLink(staff.user, id, 3)).rejects.toMatchObject({ code: "FORBIDDEN" });
    requestHeaders.current = new Headers();
    expect(await errorOf(createLink(id, 3))).toEqual([401, "UNAUTHENTICATED"]);
    expect(await prisma.supplierLink.count({ where: { purchaseOrderId: id } })).toBe(0);
  });
});

test("an expired, cancelled or changed link shows no order details", async () => {
  const expired = await sent();
  await expire(expired.id);
  const cancelled = await sent();
  expect(await read<PurchaseOrderView>(cancelLink(cancelled.id, 4))).toMatchObject({
    status: "sent",
    link: { state: "cancelled" },
  });
  const orderCancelled = await sent();
  await read(act(orderCancelled.id, "cancel", 4));
  const { token } = await sent();
  const changed = (token.startsWith("A") ? "B" : "A") + token.slice(1);

  await expectDead(
    expired.token, cancelled.token, orderCancelled.token, changed,
    `${token}x`, token.slice(1), "", null, 7, { token }, undefined,
  );
  for (const { id } of [expired, cancelled]) {
    expect(await stateOf(id)).toMatchObject({ status: "sent" });
  }
  expect(await errorOf(cancelLink(cancelled.id, 5))).toEqual([409, "ORDER_STATUS_CHANGED"]);
});

test("opening the link 10 times does not accept the order", async () => {
  const { id, token } = await sent();
  const before = await stateOf(id);
  await Promise.all(Array.from({ length: 10 }, () => readOrder(open(token))));
  expect(await stateOf(id)).toEqual(before);
  expect(before).toEqual({ status: "sent", version: 4, link: "active" });
});

test("the supplier sees the order and nothing else", async () => {
  const { number, supplier, variant, answer, token } = await sent();
  requestHeaders.current = new Headers();
  const { createdAt, lines, ...order } = await readOrder(open(token));
  expect(Date.parse(createdAt)).not.toBeNaN();
  expect(order).toEqual({
    number,
    supplierName: supplier.name,
    currency: "USD",
    expiresAt: answer.expiresAt,
    subtotal: "522.00",
    freight: "0.00",
    duty: "0.00",
    total: "522.00",
    reply: null,
  });
  expect(lines).toEqual([
    {
      id: expect.any(String),
      variant: { sku: variant.sku, productTitle: "Shirt", variantTitle: "Navy / M" },
      quantity: 120,
      unitCost: "4.35",
      lineTotal: "522.00",
    },
  ]);
});

describe("replying", () => {
  test("accepting twice records one reply", async () => {
    const { id, token, supplier, number } = await sent();
    const answers = await Promise.all(Array.from({ length: 5 }, () => readOrder(accept(token))));
    const again = await readOrder(decline(token, "Changed my mind"));
    for (const { reply } of answers) {
      expect(reply).toEqual({ decision: "accepted", reason: null, at: again.reply?.at });
    }
    expect(await stateOf(id)).toEqual({ status: "accepted", version: 5, link: "answered" });

    const replies = (await eventsOf(id)).filter(({ actorType }) => actorType === "supplier");
    expect(replies).toMatchObject([{ type: "order_accepted", actorId: null }]);
    expect(replies[0].notifications.map(({ userId }) => userId).toSorted()).toEqual(
      [creator.user.id, manager.user.id].toSorted(),
    );

    const { entries } = await getActivityPage(activityQuerySchema.parse({ by: "supplier", type: "order_accepted" }));
    expect(entries.find(({ order }) => order?.id === id)).toMatchObject({
      who: supplier.name,
      order: { id, number },
    });
  });

  test("declining needs a reason, and no session", async () => {
    const { id, token } = await sent();
    requestHeaders.current = new Headers();
    expect(await errorOf(decline(token))).toEqual([400, "INVALID_INPUT"]);
    expect(await errorOf(decline(token, "  "))).toEqual([400, "INVALID_INPUT"]);
    expect((await readOrder(decline(token, " Sold out "))).reply).toMatchObject({
      decision: "declined",
      reason: "Sold out",
    });
    expect(await getPurchaseOrderFor(manager.user, id)).toMatchObject({
      status: "declined",
      actions: ["cancel_link"],
      reply: { decision: "declined", reason: "Sold out" },
    });
  });

  test("accepting and declining at the same moment gives both the same reply", async () => {
    const { id, token } = await sent();
    const [first, second] = await Promise.all([
      readOrder(accept(token)),
      readOrder(decline(token, "No")),
    ]);
    expect(first).toEqual(second);
    expect(await stateOf(id)).toMatchObject({ status: first.reply?.decision, version: 5 });
  });

  test("an answered link still shows the reply until it expires", async () => {
    const { id, token } = await sent();
    await readOrder(accept(token));
    await read(act(id, "receive", 5));
    expect((await readOrder(open(token))).reply?.decision).toBe("accepted");
    // The database refuses a reply after the end, so the reply moves back too.
    await prisma.supplierLink.updateMany({
      where: { purchaseOrderId: id },
      data: {
        createdAt: new Date(Date.now() - 8 * DAY_MS),
        respondedAt: new Date(Date.now() - 2 * DAY_MS),
        expiresAt: new Date(Date.now() - DAY_MS),
      },
    });
    await expectDead(token);
  });

  test("an answered link can be cancelled, and the order keeps the reply", async () => {
    const { id, token } = await sent();
    await readOrder(accept(token));
    requestHeaders.current = staff.headers;
    expect(await errorOf(cancelLink(id, 5))).toEqual([403, "FORBIDDEN"]);
    requestHeaders.current = manager.headers;
    expect(await read<PurchaseOrderView>(cancelLink(id, 5))).toMatchObject({
      status: "accepted",
      version: 6,
      actions: ["receive"],
      reply: { decision: "accepted" },
      link: { state: "cancelled" },
    });
    await expectDead(token);
    expect(await errorOf(cancelLink(id, 6))).toEqual([409, "ORDER_STATUS_CHANGED"]);
    await read(act(id, "receive", 6));
  });

  test.each(["cancel the order", "make a new link"])(
    "a reply that waits while a manager is busy to %s changes nothing",
    async (what) => {
      const { id, token } = await sent();
      const isCancel = what === "cancel the order";
      const waiting = await prisma.$transaction(async (tx) => {
        await tx.purchaseOrder.update({
          where: { id },
          data: { version: 5, ...(isCancel && { status: "cancelled" }) },
        });
        await tx.supplierLink.updateMany({
          where: { purchaseOrderId: id },
          data: { revokedAt: new Date() },
        });
        const reply = accept(token);
        await waitForBlocked(1, "purchase_orders");
        return { reply };
      });
      expect(await errorOf(waiting.reply)).toEqual([404, "LINK_NOT_VALID"]);
      expect(await stateOf(id)).toEqual({
        status: isCancel ? "cancelled" : "sent",
        version: 5,
        link: "cancelled",
      });
    },
  );

  test("a reply racing with a cancellation gives one consistent result", async () => {
    for (let round = 0; round < 5; round += 1) {
      const { id, token } = await sent();
      const [reply, cancel] = await Promise.all([accept(token), act(id, "cancel", 4)]);
      const { status, link } = await stateOf(id);
      const events = (await eventsOf(id)).map(({ type }) => type);
      if (reply.status === 200) {
        expect([cancel.status, status, link]).toEqual([409, "accepted", "answered"]);
        expect(events).not.toContain("order_cancelled");
      } else {
        expect([reply.status, cancel.status, status, link]).toEqual([
          404, 200, "cancelled", "cancelled",
        ]);
        expect(events).not.toContain("order_accepted");
      }
    }
  });
});

describe("the public routes", () => {
  test("need the right origin", async () => {
    const { token } = await sent();
    expect(await errorOf(open(token, { origin: "https://evil.example" }))).toEqual([
      403, "INVALID_ORIGIN",
    ]);
  });

  test("limit the requests of one address, together", async () => {
    const { token } = await sent();
    const statuses = await Promise.all(
      Array.from({ length: 32 }, async () => (await open(token)).status),
    );
    expect(statuses.toSorted()).toEqual([...Array<number>(30).fill(200), 429, 429]);
    expect(await errorOf(accept(token))).toEqual([429, "TOO_MANY_REQUESTS"]);
    expect((await open(token, { ip: "192.0.2.2" })).status).toBe(200);

    await prisma.rateLimit.updateMany({ data: { lastRequest: Date.now() - 1 } });
    expect((await open(token)).status).toBe(200);
  });

  test("a sign-in does not remove the count", async () => {
    await open("");
    const signIn = () =>
      auth.handler(
        new Request(`${APP_URL}/api/auth/sign-in/email`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: APP_URL,
            "x-forwarded-for": "192.0.2.1",
          },
          body: JSON.stringify({ email: "nobody@example.com", password: "wrong password" }),
        }),
      );
    await signIn();
    // Better Auth deletes old rows when one of its own windows starts again.
    await prisma.rateLimit.updateMany({
      where: { key: { not: { startsWith: "supplier-link|" } } },
      data: { lastRequest: Date.now() - 50_000 },
    });
    await signIn();
    expect(
      await prisma.rateLimit.count({ where: { key: { startsWith: "supplier-link|" } } }),
    ).toBe(1);
  });
});

test("the token never reaches a log, an event or an error", async () => {
  const { id, token } = await sent();
  const answers = [await accept(token), await open(`${token}x`)];
  vi.spyOn(prisma.supplierLink, "findUnique").mockRejectedValueOnce(new Error("Lost"));
  answers.push(await open(token));
  expect(answers.map(({ status }) => status)).toEqual([200, 404, 500]);

  expect(logged).toHaveLength(1);
  const seen = JSON.stringify([
    logged,
    await Promise.all(answers.map((answer) => answer.text())),
    await eventsOf(id),
    await prisma.supplierLink.findMany({ where: { purchaseOrderId: id } }),
    await getPurchaseOrderFor(manager.user, id),
  ], (_key, value: unknown) => (typeof value === "bigint" ? String(value) : value));
  expect(seen).not.toContain(token);
});
