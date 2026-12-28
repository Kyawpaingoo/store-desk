import "server-only";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import { AppError } from "@/lib/errors";
import { recordEvent } from "@/modules/activity/record-event";
import { calculateOrderCosts } from "@/modules/reorder";
import type { PurchasingUser } from "./manager";
import { moveOrder, orderNotFound } from "./order-move";
import { findOrderRates } from "./order-rates";
import type { PurchaseOrderChange, PurchaseOrderView } from "./purchase-order";
import { getPurchaseOrderFor, LINE_ORDER } from "./purchase-order-read";

type Transaction = Prisma.TransactionClient;

export async function changePurchaseOrder(
  user: PurchasingUser,
  id: string,
  { version, freight, dutyPercent, lines }: PurchaseOrderChange,
): Promise<PurchaseOrderView> {
  await prisma.$transaction(async (tx) => {
    // The order stays locked until the commit, so its lines cannot change below.
    await moveOrder(tx, user, { id, version }, "edit", {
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
  return readOrder(user, id);
}

/** Saves the rates of this moment on the order, so that later rates never change it. */
export async function submitPurchaseOrder(
  user: PurchasingUser,
  id: string,
  version: number,
): Promise<PurchaseOrderView> {
  await prisma.$transaction(async (tx) => {
    const order = await tx.purchaseOrder.findUnique({
      where: { id },
      select: { currency: true },
    });
    if (!order) throw orderNotFound();
    const { createdById } = await moveOrder(
      tx,
      user,
      { id, version },
      "submit",
      {
        submittedAt: new Date(),
        fxSnapshot: await findOrderRates(tx, order.currency),
      },
    );

    const managers = await tx.user.findMany({
      where: { role: "manager", id: { not: createdById } },
      select: { id: true },
    });
    await recordEvent(
      tx,
      {
        type: "order_submitted",
        data: { note: null },
        actorId: user.id,
        entityId: id,
      },
      managers.map((manager) => manager.id),
    );
  });
  return readOrder(user, id);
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

/** For the answer of a change that was made. */
export async function readOrder(
  user: PurchasingUser,
  id: string,
): Promise<PurchaseOrderView> {
  const order = await getPurchaseOrderFor(user, id);
  if (!order) throw orderNotFound();
  return order;
}

function unknownLine() {
  const message = "A line does not belong to this order.";
  return new AppError(400, "INVALID_INPUT", message, { lines: message });
}
