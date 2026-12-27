import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import { retryLine } from "@/modules/stock-batches/batch-process";

const paramsSchema = z.object({ id: z.uuid("This is not a line ID.") });

export const POST = handleRoute(
  async (request, { params }: RouteContext<"/api/stock-batch-lines/[id]/retry">) => {
    const { user } = await requireSession();
    assertSameOrigin(request);
    const { id } = parseInput(paramsSchema, await params);

    return Response.json(await retryLine(user, id), {
      headers: { "Cache-Control": "no-store" },
    });
  },
);
