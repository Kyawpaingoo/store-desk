import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import {
  type NewPurchaseOrdersAnswer,
  newPurchaseOrdersSchema,
} from "@/modules/purchasing/purchase-order";
import { createPurchaseOrders } from "@/modules/purchasing/purchase-order-create";

export const POST = handleRoute(async (request) => {
  const { user } = await requireSession();
  assertSameOrigin(request);
  const body: unknown = await request.json().catch(() => null);

  const { created, orders } = await createPurchaseOrders(
    user,
    parseInput(newPurchaseOrdersSchema, body),
  );
  const answer: NewPurchaseOrdersAnswer = { orders };
  return Response.json(answer, {
    status: created ? 201 : 200,
    headers: { "Cache-Control": "no-store" },
  });
});
