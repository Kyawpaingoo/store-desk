import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireRole } from "@/lib/session";
import { newSupplierItemSchema } from "@/modules/purchasing/supplier";
import { addSupplierItem } from "@/modules/purchasing/supplier-item-write";

const paramsSchema = z.object({ id: z.uuid("This is not a supplier ID.") });

export const POST = handleRoute(
  async (request, { params }: RouteContext<"/api/suppliers/[id]/items">) => {
    const { user } = await requireRole("manager");
    assertSameOrigin(request);
    const { id } = parseInput(paramsSchema, await params);
    const body: unknown = await request.json().catch(() => null);

    const item = await addSupplierItem(
      user,
      id,
      parseInput(newSupplierItemSchema, body),
    );
    return Response.json(item, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  },
);
