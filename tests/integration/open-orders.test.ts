import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { prisma } from "@/db/client";
import type { PurchaseOrderStatus } from "@/db/generated/enums";
import { getReorderPage } from "@/modules/purchasing/reorder-read";
import { createVariant } from "../support/variants";

let createdById: string;
let supplierId: string;

beforeAll(async () => {
  const user = await prisma.user.create({
    data: { name: "Open orders", email: `${randomUUID()}@example.com` },
  });
  const supplier = await prisma.supplier.create({
    data: { name: `Supplier ${randomUUID()}`, currency: "USD", leadTimeDays: 14 },
  });
  createdById = user.id;
  supplierId = supplier.id;
});
afterAll(() => prisma.$disconnect());

async function variantToOrder() {
  const { id } = await createVariant();
  await prisma.supplierItem.create({
    data: {
      supplierId,
      variantId: id,
      unitCostMinor: 1,
      cartonSize: 1,
      minimumOrder: 500,
      preferred: true,
    },
  });
  return id;
}

const statusFields = (status: PurchaseOrderStatus) =>
  status === "draft"
    ? { status }
    : { status, submittedAt: new Date(), fxSnapshot: {} };

async function order(
  lines: { variantId: string; quantity: number }[],
  status: PurchaseOrderStatus,
  createdAt = new Date(),
) {
  const { id, number } = await prisma.purchaseOrder.create({
    data: {
      clientRequestId: randomUUID(),
      supplierId,
      currency: "USD",
      totalMinor: 0,
      createdById,
      createdAt,
      ...statusFields(status),
      lines: {
        create: lines.map((line) => ({
          ...line, unitCostMinor: 1, lineTotalMinor: line.quantity, suggestion: {},
        })),
      },
    },
  });
  return { id, number };
}

async function rowOf(variantId: string) {
  const { rows } = await getReorderPage();
  return rows.find(({ variant }) => variant.id === variantId);
}

test("draft and submitted orders are listed, newest first, and do not count", async () => {
  const [first, second, unordered] = [
    await variantToOrder(), await variantToOrder(), await variantToOrder(),
  ];
  const before = await rowOf(first);
  const older = await order(
    [{ variantId: first, quantity: 7 }, { variantId: second, quantity: 8 }],
    "submitted",
    new Date("2026-12-01T00:00:00Z"),
  );
  const newer = await order(
    [{ variantId: first, quantity: 9 }], "draft", new Date("2026-12-02T00:00:00Z"),
  );

  expect(await rowOf(first)).toEqual({
    ...before,
    openOrders: [
      { ...newer, status: "draft", quantity: 9 },
      { ...older, status: "submitted", quantity: 7 },
    ],
  });
  expect((await rowOf(second))?.openOrders).toEqual([
    { ...older, status: "submitted", quantity: 8 },
  ]);
  expect((await rowOf(unordered))?.openOrders).toEqual([]);
});

test("orders in every other status are not listed", async () => {
  const variantId = await variantToOrder();
  for (const status of [
    "approved", "sent", "accepted", "declined", "received", "cancelled",
  ] as const) {
    await order([{ variantId, quantity: 10 }], status);
  }
  expect(await rowOf(variantId)).toMatchObject({ onOrder: 30, openOrders: [] });
});

test("the list follows the status of an order", async () => {
  const variantId = await variantToOrder();
  const { id, number } = await order([{ variantId, quantity: 5 }], "draft");
  const move = async (status: PurchaseOrderStatus) => {
    await prisma.purchaseOrder.update({ where: { id }, data: statusFields(status) });
    const row = await rowOf(variantId);
    return [row?.onOrder, row?.openOrders];
  };
  const open = { id, number, quantity: 5 };

  expect(await move("submitted")).toEqual([0, [{ ...open, status: "submitted" }]]);
  expect(await move("approved")).toEqual([5, []]);
  expect(await move("cancelled")).toEqual([0, []]);
});
