import "server-only";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import { AppError } from "@/lib/errors";
import { calculateOrderCosts } from "@/modules/reorder";
import { findOrderRates } from "./order-rates";
import type { PurchaseOrderChange, PurchaseOrderDetails } from "./purchase-order";
import { getPurchaseOrder, LINE_ORDER } from "./purchase-order-read";

type Transaction = Prisma.TransactionClient;

export async function changePurchaseOrder(
  id: string,
  { version, freight, dutyPercent, lines }: PurchaseOrderChange,
): Promise<PurchaseOrderDetails> {
  await prisma.$transaction(async (tx) => {
    // The order stays locked until the commit, so its lines cannot change below.
    await updateDraft(tx, id, version, {
      freightMinor: freight,
      dutyRate: dutyPercent,
    });

    const stored = await tx.purchaseOrderLine.findMany({
      where: { purchaseOrderId: id },
      orderBy: LINE_ORDER,
      select: { id: true, unitCostMinor: true },
    });
    const quantities = new Map(lines.map((line) => [line.id, line.quantity]));
    const kept = stored.flatMap((line) => {
      const quantity = quantities.get(line.id);
      return quantity === undefined ? [] : [{ ...line, quantity }];
    });
    if (kept.length !== lines.length) throw unknownLine();

    const costs = calculateOrderCosts({
      lines: kept,
      freightMinor: freight,
      dutyRate: dutyPercent,
    });
    await tx.purchaseOrderLine.deleteMany({
      where: { purchaseOrderId: id, id: { notIn: kept.map((line) => line.id) } },
    });
    await saveLines(
      tx,
      kept.map((line, index) => ({
        id: line.id,
        quantity: line.quantity,
        ...costs.lines[index],
      })),
    );
    await tx.purchaseOrder.update({
      where: { id },
      data: { totalMinor: costs.totalMinor },
      select: { id: true },
    });
  });
  return readOrder(id);
}

/** Saves the rates of this moment on the order, so that later rates never change it. */
export async function submitPurchaseOrder(
  id: string,
  version: number,
): Promise<PurchaseOrderDetails> {
  await prisma.$transaction(async (tx) => {
    const order = await tx.purchaseOrder.findUnique({
      where: { id },
      select: { currency: true },
    });
    if (!order) throw orderNotFound();
    await updateDraft(tx, id, version, {
      status: "submitted",
      submittedAt: new Date(),
      fxSnapshot: await findOrderRates(tx, order.currency),
    });
  });
  return readOrder(id);
}

/** Refuses the change when somebody else changed the order first. */
async function updateDraft(
  tx: Transaction,
  id: string,
  version: number,
  data: Prisma.PurchaseOrderUpdateManyMutationInput,
) {
  const { count } = await tx.purchaseOrder.updateMany({
    where: { id, version, status: "draft" },
    data: { ...data, version: { increment: 1 } },
  });
  if (count === 1) return;

  const order = await tx.purchaseOrder.findUnique({
    where: { id },
    select: { status: true },
  });
  if (!order) throw orderNotFound();
  if (order.status !== "draft") {
    throw new AppError(
      409,
      "ORDER_NOT_DRAFT",
      "This order was already submitted, so it cannot be changed.",
    );
  }
  throw new AppError(
    409,
    "ORDER_VERSION_CHANGED",
    "Someone else changed this order. Reload to see the latest version.",
  );
}

interface LineAmounts {
  id: string;
  quantity: number;
  lineTotalMinor: bigint;
  freightShareMinor: bigint;
  dutyMinor: bigint;
}

async function saveLines(tx: Transaction, lines: LineAmounts[]) {
  // JSON has no bigint, so the amounts travel as text.
  const rows = JSON.stringify(lines, (_key, value: unknown) =>
    typeof value === "bigint" ? value.toString() : value,
  );
  await tx.$executeRaw`
    UPDATE purchase_order_lines l SET
      quantity = row.quantity,
      line_total_minor = row."lineTotalMinor",
      freight_share_minor = row."freightShareMinor",
      duty_minor = row."dutyMinor"
    FROM jsonb_to_recordset(${rows}::jsonb) AS row(
      id uuid, quantity integer, "lineTotalMinor" bigint,
      "freightShareMinor" bigint, "dutyMinor" bigint
    )
    WHERE l.id = row.id`;
}

async function readOrder(id: string) {
  const order = await getPurchaseOrder(id);
  if (!order) throw orderNotFound();
  return order;
}

function orderNotFound() {
  return new AppError(404, "ORDER_NOT_FOUND", "This order does not exist.");
}

function unknownLine() {
  const message = "A line does not belong to this order.";
  return new AppError(400, "INVALID_INPUT", message, { lines: message });
}
