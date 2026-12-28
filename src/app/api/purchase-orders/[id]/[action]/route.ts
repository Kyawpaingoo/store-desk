import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireRole, requireSession } from "@/lib/session";
import {
  DECISION_ACTIONS,
  decidePurchaseOrder,
} from "@/modules/purchasing/order-decisions";
import { ORDER_RULES } from "@/modules/purchasing/order-transitions";
import {
  orderActionSchema,
  orderRejectSchema,
} from "@/modules/purchasing/purchase-order";

const paramsSchema = z.object({
  id: z.uuid("This is not an order ID."),
  action: z.enum(DECISION_ACTIONS, "This is not an action."),
});

export const POST = handleRoute(
  async (
    request,
    { params }: RouteContext<"/api/purchase-orders/[id]/[action]">,
  ) => {
    const { user } = await requireSession();
    assertSameOrigin(request);
    const { id, action } = parseInput(paramsSchema, await params);
    if (ORDER_RULES[action].who !== "anyone") await requireRole("manager");
    const body: unknown = await request.json().catch(() => null);

    const decision = parseInput(
      action === "reject" ? orderRejectSchema : orderActionSchema,
      body,
    );
    return Response.json(await decidePurchaseOrder(user, id, action, decision), {
      headers: { "Cache-Control": "no-store" },
    });
  },
);
