import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireRole } from "@/lib/session";
import { supplierItemChangeSchema } from "@/modules/purchasing/supplier";
import {
  removeSupplierItem,
  updateSupplierItem,
} from "@/modules/purchasing/supplier-item-write";

const paramsSchema = z.object({ id: z.uuid("This is not an item ID.") });

type Context = RouteContext<"/api/supplier-items/[id]">;

export const PATCH = handleRoute(async (request, { params }: Context) => {
  const { user } = await requireRole("manager");
  assertSameOrigin(request);
  const { id } = parseInput(paramsSchema, await params);
  const body: unknown = await request.json().catch(() => null);

  const item = await updateSupplierItem(
    user,
    id,
    parseInput(supplierItemChangeSchema, body),
  );
  return Response.json(item, { headers: { "Cache-Control": "no-store" } });
});

export const DELETE = handleRoute(async (request, { params }: Context) => {
  const { user } = await requireRole("manager");
  assertSameOrigin(request);
  const { id } = parseInput(paramsSchema, await params);

  await removeSupplierItem(user, id);
  return new Response(null, { status: 204 });
});
