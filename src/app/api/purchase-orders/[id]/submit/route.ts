import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import { purchaseOrderSubmitSchema } from "@/modules/purchasing/purchase-order";
import { submitPurchaseOrder } from "@/modules/purchasing/purchase-order-write";

const paramsSchema = z.object({ id: z.uuid("This is not an order ID.") });

export const POST = handleRoute(
  async (
    request,
    { params }: RouteContext<"/api/purchase-orders/[id]/submit">,
  ) => {
    const { user } = await requireSession();
    assertSameOrigin(request);
    const { id } = parseInput(paramsSchema, await params);
    const body: unknown = await request.json().catch(() => null);

    const { version } = parseInput(purchaseOrderSubmitSchema, body);
    return Response.json(await submitPurchaseOrder(user, id, version), {
      headers: { "Cache-Control": "no-store" },
    });
  },
);
