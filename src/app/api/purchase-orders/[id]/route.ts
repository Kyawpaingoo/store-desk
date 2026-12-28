import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import { purchaseOrderChangeSchema } from "@/modules/purchasing/purchase-order";
import { changePurchaseOrder } from "@/modules/purchasing/purchase-order-write";

const paramsSchema = z.object({ id: z.uuid("This is not an order ID.") });

export const PATCH = handleRoute(
  async (request, { params }: RouteContext<"/api/purchase-orders/[id]">) => {
    const { user } = await requireSession();
    assertSameOrigin(request);
    const { id } = parseInput(paramsSchema, await params);
    const body: unknown = await request.json().catch(() => null);

    const order = await changePurchaseOrder(
      user,
      id,
      parseInput(purchaseOrderChangeSchema, body),
    );
    return Response.json(order, { headers: { "Cache-Control": "no-store" } });
  },
);
