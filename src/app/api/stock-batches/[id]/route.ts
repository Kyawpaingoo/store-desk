import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import { getBatch } from "@/modules/stock-batches/batch-read";

const paramsSchema = z.object({ id: z.uuid("This is not a save ID.") });

export const GET = handleRoute(
  async (_request, { params }: RouteContext<"/api/stock-batches/[id]">) => {
    const { user } = await requireSession();
    const { id } = parseInput(paramsSchema, await params);

    return Response.json(await getBatch(user, id), {
      headers: { "Cache-Control": "no-store" },
    });
  },
);
