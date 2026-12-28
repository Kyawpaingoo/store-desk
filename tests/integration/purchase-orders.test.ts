import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as ADD_RATE } from "@/app/api/fx-rates/route";
import { PATCH } from "@/app/api/purchase-orders/[id]/route";
import { POST as SUBMIT } from "@/app/api/purchase-orders/[id]/submit/route";
import { POST } from "@/app/api/purchase-orders/route";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import type {
  NewPurchaseOrdersAnswer,
  PurchaseOrderDetails,
  PurchaseOrderStatus,
} from "@/modules/purchasing/purchase-order";
import {
  getPurchaseOrder,
  listPurchaseOrders,
} from "@/modules/purchasing/purchase-order-read";
import { getReorderPage } from "@/modules/purchasing/reorder-read";
import type { Currency } from "@/modules/purchasing/supplier";
import { signInAs } from "../support/session";
import { createVariant } from "../support/variants";

const APP_URL = "http://localhost:3000";

const { requestHeaders } = vi.hoisted(() => ({
  requestHeaders: { current: new Headers() },
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders.current),
}));

type Session = Awaited<ReturnType<typeof signInAs>>;
let manager: Session;
let staff: Session;
let warehouse: string;
let shop: string;
let closed: string;

function request(method: string, body: unknown, origin = APP_URL) {
  return new Request(`${APP_URL}/api/test`, {
    method,
    headers: { origin },
    body: JSON.stringify(body),
  });
}
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const send = {
  create: (body: unknown, origin?: string) => POST(request("POST", body, origin)),
  change: (id: string, body: unknown, origin?: string) =>
    PATCH(request("PATCH", body, origin), context(id)),
  submit: (id: string, body: unknown, origin?: string) =>
    SUBMIT(request("POST", body, origin), context(id)),
};

async function read<Body>(answer: Promise<Response>, status = 200) {
  const response = await answer;
  expect(response.status).toBe(status);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return (await response.json()) as Body;
}

async function expectError(answer: Promise<Response>, status: number, code: string) {
  const response = await answer;
  const { error } = (await response.json()) as { error: { code: string } };
  expect([response.status, error.code]).toEqual([status, code]);
}

const createSupplier = (currency: Currency = "USD", leadTimeDays: number | null = 14) =>
  prisma.supplier.create({
    data: { name: `Supplier ${randomUUID()}`, currency, leadTimeDays },
  });

/** A variant with 84 sold, a safety stock of 10 and 30 in stock: the first row of spec 6.3. */
async function stockedVariant(
  supplierId: string | null,
  item: Partial<Prisma.SupplierItemUncheckedCreateInput> = {},
) {
  const { id } = await createVariant({ sku: `PO-${randomUUID()}` });
  await prisma.reorderSetting.create({
    data: { variantId: id, safetyStock: 10, coverDays: 30 },
  });
  await prisma.dailySale.createMany({
    data: [
      { variantId: id, salesDate: new Date("2026-12-01"), units: 80 },
      { variantId: id, salesDate: new Date("2026-12-02"), units: 4 },
    ],
  });
  const shopifyUpdatedAt = new Date();
  await prisma.stockLevel.createMany({
    data: [
      { variantId: id, locationId: warehouse, available: 35, shopifyUpdatedAt },
      { variantId: id, locationId: shop, available: -5, shopifyUpdatedAt },
      { variantId: id, locationId: closed, available: 1000, shopifyUpdatedAt },
    ],
  });
  if (supplierId) {
    await prisma.supplierItem.create({
      data: {
        supplierId,
        variantId: id,
        unitCostMinor: 435,
        cartonSize: 24,
        minimumOrder: 100,
        preferred: true,
        ...item,
      },
    });
  }
  return id;
}

const newOrders = (
  lines: { variantId: string; supplierId: string; quantity: number }[],
  clientRequestId: string = randomUUID(),
) => ({ clientRequestId, lines });

async function createOrder(currency: Currency = "USD", quantity = 120, variants = 1) {
  const { id: supplierId } = await createSupplier(currency);
  const lines = await Promise.all(
    Array.from({ length: variants }, async () => ({
      variantId: await stockedVariant(supplierId),
      supplierId,
      quantity,
    })),
  );
  const { orders } = await read<NewPurchaseOrdersAnswer>(
    send.create(newOrders(lines)),
    201,
  );
  return details(orders[0].id);
}

async function details(id: string) {
  const order = await getPurchaseOrder(id);
  if (!order) throw new Error("The order does not exist.");
  return order;
}

const changeOf = (order: PurchaseOrderDetails, change = {}) => ({
  version: order.version,
  freight: "0",
  dutyPercent: "0",
  lines: order.lines.map(({ id, quantity }) => ({ id, quantity })),
  ...change,
});

async function addRate(toCurrency: Currency, rate: string) {
  requestHeaders.current = manager.headers;
  await read(ADD_RATE(request("POST", { fromCurrency: "USD", toCurrency, rate })), 201);
  requestHeaders.current = staff.headers;
}

const rowOf = async (variantId: string) =>
  (await getReorderPage()).rows.find(({ variant }) => variant.id === variantId);

beforeAll(async () => {
  manager = await signInAs("manager", "Orders manager");
  staff = await signInAs("staff", "Orders staff");
  const [first, second, third] = await prisma.location.createManyAndReturn({
    data: [true, true, false].map((active, index) => ({
      shopifyLocationId: `gid://shopify/Location/9000${index}`,
      name: `Orders ${index}`,
      active,
    })),
  });
  [warehouse, shop, closed] = [first.id, second.id, third.id];
});
beforeEach(() => {
  requestHeaders.current = staff.headers;
});
afterAll(() => prisma.$disconnect());

describe("the reorder page", () => {
  test("adds up active locations and sales, and suggests an amount", async () => {
    const supplier = await createSupplier("GBP");
    const id = await stockedVariant(supplier.id);
    expect(await rowOf(id)).toMatchObject({
      available: 30,
      onOrder: 0,
      supplier: { id: supplier.id, name: supplier.name, currency: "GBP" },
      unitCost: "4.35",
      calculation: {
        status: "calculated",
        inputs: { unitsSold28Days: 84, available: 30 },
        reorderPoint: 52,
        targetStock: 142,
        suggested: 120,
      },
    });
  });

  test("shows what is missing, and uses the default settings", async () => {
    const { id: supplierId } = await createSupplier("USD", null);
    const bare = await createVariant();
    const id = await stockedVariant(supplierId, { cartonSize: null });
    expect(await rowOf(bare.id)).toMatchObject({
      available: 0,
      supplier: null,
      unitCost: null,
      calculation: { missing: ["supplier", "lead_time", "carton_size"] },
    });
    expect((await rowOf(id))?.calculation).toEqual({
      status: "setup_needed",
      missing: ["lead_time", "carton_size"],
    });

    const { id: ready } = await createSupplier();
    await prisma.supplierItem.create({
      data: {
        supplierId: ready, variantId: bare.id, unitCostMinor: 1, cartonSize: 1, preferred: true,
      },
    });
    expect((await rowOf(bare.id))?.calculation).toMatchObject({
      inputs: { safetyStock: 0, coverDays: 30 },
    });
  });

  test("leaves out untracked and deleted variants", async () => {
    const untracked = await createVariant({ tracked: false });
    const deleted = await createVariant({ deletedAt: new Date() });
    expect(await rowOf(untracked.id)).toBeUndefined();
    expect(await rowOf(deleted.id)).toBeUndefined();
  });

  test("survives settings that are too large", async () => {
    const { id: supplierId } = await createSupplier();
    const slow = await createSupplier("USD", 5000);
    const id = await stockedVariant(supplierId, { minimumOrder: 2_000_000_000 });
    await prisma.reorderSetting.update({
      where: { variantId: id },
      data: { safetyStock: 2_000_000_000, coverDays: 2_000_000_000 },
    });
    const other = await stockedVariant(slow.id, { cartonSize: 5_000_000 });

    expect((await rowOf(id))?.calculation).toMatchObject({
      inputs: { safetyStock: 1_000_000, coverDays: 3650, minimumOrder: 1_000_000 },
    });
    expect((await rowOf(other))?.calculation).toMatchObject({
      missing: ["lead_time", "carton_size"],
    });
  });

  test("counts what is approved, sent or accepted as on order", async () => {
    const { id: supplierId } = await createSupplier();
    const variantId = await stockedVariant(supplierId);
    const statuses: PurchaseOrderStatus[] = [
      "draft", "submitted", "approved", "sent", "accepted", "declined", "received", "cancelled",
    ];
    for (const [index, status] of statuses.entries()) {
      const quantity = 10 ** index;
      await prisma.purchaseOrder.create({
        data: {
          clientRequestId: randomUUID(),
          supplierId,
          status,
          currency: "USD",
          totalMinor: quantity,
          createdById: staff.user.id,
          ...(status !== "draft" && { submittedAt: new Date(), fxSnapshot: {} }),
          lines: {
            create: {
              variantId, quantity, unitCostMinor: 1, lineTotalMinor: quantity, suggestion: {},
            },
          },
        },
      });
    }
    expect((await rowOf(variantId))?.onOrder).toBe(11_100);
  });
});

describe("creating orders", () => {
  test("makes one draft per supplier with a copy of the costs", async () => {
    const [usd, thb] = await Promise.all([createSupplier("USD"), createSupplier("THB")]);
    const [a, b, c] = [
      await stockedVariant(usd.id),
      await stockedVariant(thb.id, { unitCostMinor: 100 }),
      await stockedVariant(usd.id, { unitCostMinor: 5 }),
    ];
    const body = newOrders([
      { variantId: a, supplierId: usd.id, quantity: 7 },
      { variantId: b, supplierId: thb.id, quantity: 1 },
      { variantId: c, supplierId: usd.id, quantity: 2 },
    ]);
    const { orders } = await read<NewPurchaseOrdersAnswer>(send.create(body), 201);
    expect(orders.map(({ supplierName }) => supplierName).toSorted()).toEqual(
      [usd.name, thb.name].toSorted(),
    );

    // Later changes of the supplier's data do not reach the order.
    await prisma.supplierItem.updateMany({
      where: { supplierId: usd.id },
      data: { unitCostMinor: 999, cartonSize: 1 },
    });
    const order = await details(
      orders.find(({ supplierName }) => supplierName === usd.name)?.id ?? "",
    );
    expect(order).toMatchObject({
      status: "draft",
      currency: "USD",
      version: 1,
      subtotal: "30.55",
      freight: "0.00",
      dutyPercent: "0",
      duty: "0.00",
      total: "30.55",
      lineCount: 2,
      createdBy: "Orders staff",
      submittedAt: null,
    });
    expect(order.number).toMatch(/^PO-\d{4,}$/);
    expect(order.lines.find(({ variant }) => variant.id === a)).toMatchObject({
      quantity: 7,
      unitCost: "4.35",
      lineTotal: "30.45",
      suggestion: { suggested: 120, inputs: { cartonSize: 24 } },
    });
    expect((await listPurchaseOrders()).map(({ id }) => id)).toEqual(
      expect.arrayContaining(orders.map(({ id }) => id)),
    );
  });

  test("the same request 10 times at once makes each order once", async () => {
    const [first, second] = await Promise.all([createSupplier(), createSupplier()]);
    const body = newOrders([
      { variantId: await stockedVariant(first.id), supplierId: first.id, quantity: 1 },
      { variantId: await stockedVariant(second.id), supplierId: second.id, quantity: 1 },
    ]);
    const answers = await Promise.all(Array.from({ length: 10 }, () => send.create(body)));

    expect(answers.map(({ status }) => status).toSorted()).toEqual([
      ...Array<number>(9).fill(200),
      201,
    ]);
    const bodies = await Promise.all(answers.map((answer) => answer.json()));
    expect(new Set(bodies.map((answer) => JSON.stringify(answer))).size).toBe(1);
    const { clientRequestId } = body;
    expect(await prisma.purchaseOrder.count({ where: { clientRequestId } })).toBe(2);

    requestHeaders.current = manager.headers;
    await expectError(send.create(body), 409, "REQUEST_ID_USED");
  });

  test("one line that changed or needs setup stops every order", async () => {
    const { id: supplierId } = await createSupplier();
    const good = { variantId: await stockedVariant(supplierId), supplierId, quantity: 1 };
    const line = (variantId: string) => ({ variantId, supplierId, quantity: 1 });
    const other = await createSupplier();
    const deleted = await stockedVariant(supplierId);
    await prisma.variant.update({ where: { id: deleted }, data: { deletedAt: new Date() } });
    const noCarton = await stockedVariant(supplierId, { cartonSize: null });

    for (const [variantId, code] of [
      [await stockedVariant(other.id), "REORDER_CHANGED"],
      [await stockedVariant(null), "REORDER_CHANGED"],
      [deleted, "REORDER_CHANGED"],
      [randomUUID(), "REORDER_CHANGED"],
      [noCarton, "REORDER_SETUP_NEEDED"],
    ]) {
      await expectError(send.create(newOrders([good, line(variantId)])), 409, code);
    }
    expect(await prisma.purchaseOrder.count({ where: { supplierId } })).toBe(0);
  });

  test("a total that does not fit is refused", async () => {
    const { id: supplierId } = await createSupplier();
    const variantId = await stockedVariant(supplierId, {
      unitCostMinor: BigInt("9000000000000000000"),
    });
    await expectError(
      send.create(newOrders([{ variantId, supplierId, quantity: 2 }])), 409, "ORDER_TOO_LARGE",
    );
  });

  test("invalid input is refused", async () => {
    const line = { variantId: randomUUID(), supplierId: randomUUID(), quantity: 1 };
    const lines = Array.from({ length: 201 }, () => ({ ...line, variantId: randomUUID() }));
    for (const body of [
      null,
      newOrders([]),
      newOrders(lines),
      newOrders([line, line]),
      newOrders([{ ...line, quantity: 0 }]),
      newOrders([{ ...line, quantity: 1_000_001 }]),
      newOrders([line], "1"),
    ]) {
      await expectError(send.create(body), 400, "INVALID_INPUT");
    }
  });
});

describe("changing a draft", () => {
  test("calculates every amount again, and removes a line that is left out", async () => {
    const order = await createOrder("USD", 1, 4);
    const lines = order.lines.slice(0, 3).map(({ id }) => ({ id, quantity: 2 }));
    const saved = await read<PurchaseOrderDetails>(
      send.change(order.id, changeOf(order, { freight: "10", dutyPercent: "7.5", lines })),
    );
    expect(saved).toMatchObject({
      version: 2,
      lineCount: 3,
      subtotal: "26.10",
      freight: "10.00",
      dutyPercent: "7.5",
      duty: "1.95",
      total: "38.05",
    });
    expect(saved.lines.map(({ freightShare }) => freightShare)).toEqual(["3.34", "3.33", "3.33"]);
    expect(saved).toEqual(await details(order.id));
  });

  test("of two simultaneous changes, one wins", async () => {
    const order = await createOrder("USD", 1, 2);
    const answers = await Promise.all([
      send.change(order.id, changeOf(order, { freight: "1" })),
      send.change(order.id, changeOf(order, { freight: "2", lines: changeOf(order).lines.slice(1) })),
    ]);
    expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 409]);
    const winner = answers.find(({ status }) => status === 200);
    const loser = answers.find(({ status }) => status === 409);
    expect(await loser?.json()).toMatchObject({ error: { code: "ORDER_VERSION_CHANGED" } });
    expect(await winner?.json()).toEqual(await details(order.id));
  });

  test("a refused change leaves the order as it was", async () => {
    const order = await createOrder();
    const other = await createOrder();
    const own = changeOf(order).lines;
    for (const change of [
      { lines: [] },
      { lines: [...own, ...own] },
      { lines: [...own, { id: other.lines[0].id, quantity: 1 }] },
      { freight: "-1" },
      { freight: "1,5" },
      { dutyPercent: "100.1" },
    ]) {
      await expectError(send.change(order.id, changeOf(order, change)), 400, "INVALID_INPUT");
    }
    await expectError(send.change(randomUUID(), changeOf(order)), 404, "ORDER_NOT_FOUND");
    expect(await details(order.id)).toEqual(order);
    expect(await details(other.id)).toEqual(other);
  });
});

describe("submitting", () => {
  test("the worked example of the spec, and later rates change nothing", async () => {
    await addRate("THB", "35.1234");
    await addRate("GBP", "0.7512");
    const draft = await createOrder("USD", 120);
    const saved = await read<PurchaseOrderDetails>(
      send.change(draft.id, changeOf(draft, { freight: "60", dutyPercent: "5" })),
    );
    const amounts = {
      subtotal: "522.00",
      freight: "60.00",
      duty: "26.10",
      total: "608.10",
      converted: [
        { currency: "GBP", amount: "456.80", rate: "0.7512" },
        { currency: "THB", amount: "21358.54", rate: "35.1234" },
      ],
    };
    expect(saved).toMatchObject({ status: "draft", ...amounts });

    const submitted = await read<PurchaseOrderDetails>(
      send.submit(draft.id, { version: saved.version }),
    );
    expect(submitted).toMatchObject({
      status: "submitted",
      version: 3,
      submittedAt: expect.any(String),
      ...amounts,
    });
    const stored = await prisma.purchaseOrder.findUnique({ where: { id: draft.id } });
    expect(stored?.fxSnapshot).toEqual({
      THB: { rate: "35.1234", effectiveAt: expect.any(String) },
      GBP: { rate: "0.7512", effectiveAt: expect.any(String) },
    });

    const open = await createOrder("USD", 120);
    await addRate("THB", "40");
    expect(await details(draft.id)).toEqual(submitted);
    expect((await details(open.id)).converted).toContainEqual({
      currency: "THB", amount: "20880.00", rate: "40",
    });
  });

  test("a missing rate does not stop it", async () => {
    const order = await createOrder("THB");
    const submitted = await read<PurchaseOrderDetails>(send.submit(order.id, { version: 1 }));
    expect(submitted.converted).toContainEqual({ currency: "GBP", amount: null, rate: null });
  });

  test("an old version and a submitted order are refused", async () => {
    const order = await createOrder();
    await read(send.change(order.id, changeOf(order)));
    await expectError(send.submit(order.id, { version: 1 }), 409, "ORDER_VERSION_CHANGED");

    const answers = await Promise.all(
      Array.from({ length: 3 }, () => send.submit(order.id, { version: 2 })),
    );
    expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 409, 409]);
    const submitted = await details(order.id);
    await expectError(send.submit(order.id, { version: 3 }), 409, "ORDER_NOT_DRAFT");
    await expectError(send.change(order.id, changeOf(submitted)), 409, "ORDER_NOT_DRAFT");
    await expectError(send.submit(randomUUID(), { version: 1 }), 404, "ORDER_NOT_FOUND");
    expect(await details(order.id)).toEqual(submitted);
  });
});

test.each([
  ["no session", () => new Headers(), undefined, 401, "UNAUTHENTICATED"],
  ["another origin", () => staff.headers, "https://attacker.example", 403, "INVALID_ORIGIN"],
])("%s changes nothing", async (_name, headers, origin, status, code) => {
  const order = await createOrder();
  const { supplierId, lines } = order;
  const body = newOrders([{ variantId: lines[0].variant.id, supplierId, quantity: 1 }]);
  requestHeaders.current = headers();

  await expectError(send.create(body, origin), status, code);
  await expectError(send.change(order.id, changeOf(order), origin), status, code);
  await expectError(send.submit(order.id, { version: 1 }, origin), status, code);
  expect(await details(order.id)).toEqual(order);
  expect(await prisma.purchaseOrder.count({ where: { supplierId } })).toBe(1);
});

test("an unknown order ID gives nothing", async () => {
  expect(await getPurchaseOrder(randomUUID())).toBeNull();
  expect(await getPurchaseOrder("not-an-id")).toBeNull();
});
