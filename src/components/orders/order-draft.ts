import type { FieldErrors } from "@/components/forms/input-errors";
import { parseQuantity } from "@/components/stock/quantity";
import {
  purchaseOrderChangeSchema,
  type PurchaseOrderChangeBody,
  type PurchaseOrderDetails,
  type PurchaseOrderLineView,
} from "@/modules/purchasing/purchase-order";
import {
  calculateOrderCosts,
  convertTotal,
  formatMoney,
  parseMoney,
} from "@/modules/reorder";

/** What the user changed. Everything else comes from the saved order, also after it changed. */
export interface OrderEdits {
  freight?: string;
  dutyPercent?: string;
  /** Typed text by line ID. */
  quantities: Readonly<Record<string, string>>;
  removed: readonly string[];
}

export const NO_EDITS: OrderEdits = { quantities: {}, removed: [] };

export type OrderAmounts = Pick<
  PurchaseOrderDetails,
  "subtotal" | "freight" | "duty" | "total" | "converted"
> & {
  /** By line ID. */
  lines: Record<
    string,
    Pick<PurchaseOrderLineView, "lineTotal" | "freightShare" | "duty">
  >;
};

export interface OrderDraft {
  lines: PurchaseOrderLineView[];
  freight: string;
  dutyPercent: string;
  quantityText: (line: PurchaseOrderLineView) => string;
  hasEdits: boolean;
  /** What a save sends. */
  body: PurchaseOrderChangeBody;
  errors: FieldErrors;
  lineErrors: FieldErrors;
  /** Null while a value cannot be used. */
  amounts: OrderAmounts | null;
}

export function readDraft(
  order: PurchaseOrderDetails,
  edits: OrderEdits,
): OrderDraft {
  const lines = order.lines.filter(({ id }) => !edits.removed.includes(id));
  const freight = edits.freight ?? order.freight;
  const dutyPercent = edits.dutyPercent ?? order.dutyPercent;
  const quantityText = ({ id, quantity }: PurchaseOrderLineView) =>
    edits.quantities[id] ?? String(quantity);

  const body: PurchaseOrderChangeBody = {
    version: order.version,
    freight,
    dutyPercent,
    lines: lines.map((line) => ({
      id: line.id,
      quantity: parseQuantity(quantityText(line)) ?? NaN,
    })),
  };
  const hasEdits =
    lines.length < order.lines.length ||
    freight !== order.freight ||
    dutyPercent !== order.dutyPercent ||
    lines.some((line) => quantityText(line) !== String(line.quantity));

  const checked = purchaseOrderChangeSchema.safeParse(body);
  const errors: FieldErrors = {};
  const lineErrors: FieldErrors = {};
  for (const { path, message } of checked.error?.issues ?? []) {
    const [field, index] = path;
    if (field === "lines" && typeof index === "number") {
      lineErrors[lines[index].id] ??= message;
    } else errors[String(field)] ??= message;
  }

  return {
    lines,
    freight,
    dutyPercent,
    quantityText,
    hasEdits,
    body,
    errors,
    lineErrors,
    amounts: checked.success ? preview(order, lines, checked.data) : null,
  };
}

/** The same calculation as on the server, so a save changes none of these amounts. */
function preview(
  order: PurchaseOrderDetails,
  lines: PurchaseOrderLineView[],
  change: ReturnType<typeof purchaseOrderChangeSchema.parse>,
): OrderAmounts {
  const costs = calculateOrderCosts({
    lines: lines.map(({ unitCost }, index) => ({
      quantity: change.lines[index].quantity,
      unitCostMinor: readMoney(unitCost),
    })),
    freightMinor: change.freight,
    dutyRate: change.dutyPercent,
  });

  return {
    lines: Object.fromEntries(
      lines.map(({ id }, index) => {
        const { lineTotalMinor, freightShareMinor, dutyMinor } =
          costs.lines[index];
        return [
          id,
          {
            lineTotal: formatMoney(lineTotalMinor),
            freightShare: formatMoney(freightShareMinor),
            duty: formatMoney(dutyMinor),
          },
        ];
      }),
    ),
    subtotal: formatMoney(costs.subtotalMinor),
    freight: formatMoney(costs.freightMinor),
    duty: formatMoney(costs.dutyMinor),
    total: formatMoney(costs.totalMinor),
    converted: order.converted.map(({ currency, rate }) => ({
      currency,
      rate,
      amount: rate && formatMoney(convertTotal(costs.totalMinor, rate)),
    })),
  };
}

function readMoney(text: string) {
  const money = parseMoney(text);
  if (!money.ok) throw new Error("The server sent an amount that is not valid.");
  return money.minor;
}

export function savedAmounts(order: PurchaseOrderDetails): OrderAmounts {
  const { subtotal, freight, duty, total, converted, lines } = order;
  return {
    subtotal,
    freight,
    duty,
    total,
    converted,
    lines: Object.fromEntries(
      lines.map(({ id, lineTotal, freightShare, duty: lineDuty }) => [
        id,
        { lineTotal, freightShare, duty: lineDuty },
      ]),
    ),
  };
}

/** The page and the last answer can both be the newest. With the same version, the page is. */
export function newestOrder<Order extends PurchaseOrderDetails>(
  page: Order,
  answer: Order | null,
) {
  return answer && answer.version > page.version ? answer : page;
}
