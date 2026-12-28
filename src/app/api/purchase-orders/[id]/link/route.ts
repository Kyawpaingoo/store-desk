import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireRole } from "@/lib/session";
import { orderLinkSchema } from "@/modules/purchasing/purchase-order";
import {
  cancelSupplierLink,
  createSupplierLink,
} from "@/modules/purchasing/supplier-link";

const NO_STORE = { "Cache-Control": "no-store" };

const paramsSchema = z.object({ id: z.uuid("This is not an order ID.") });

type Context = RouteContext<"/api/purchase-orders/[id]/link">;

export const POST = handleRoute(async (request, { params }: Context) => {
  const { user } = await requireRole("manager");
  assertSameOrigin(request);
  const { id } = parseInput(paramsSchema, await params);
  const body: unknown = await request.json().catch(() => null);

  const { version } = parseInput(orderLinkSchema, body);
  return Response.json(await createSupplierLink(user, id, version), {
    status: 201,
    headers: NO_STORE,
  });
});

export const DELETE = handleRoute(async (request, { params }: Context) => {
  const { user } = await requireRole("manager");
  assertSameOrigin(request);
  const { id } = parseInput(paramsSchema, await params);
  const body: unknown = await request.json().catch(() => null);

  const { version } = parseInput(orderLinkSchema, body);
  return Response.json(await cancelSupplierLink(user, id, version), {
    headers: NO_STORE,
  });
});
