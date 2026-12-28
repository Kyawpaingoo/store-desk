import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import { resolveLine } from "@/modules/stock-batches/batch-resolve";
import { resolutionSchema } from "@/modules/stock-batches/new-batch";

// The most that Vercel Hobby allows.
export const maxDuration = 300;

const paramsSchema = z.object({ id: z.uuid("This is not a line ID.") });

export const POST = handleRoute(
  async (
    request,
    { params }: RouteContext<"/api/stock-batch-lines/[id]/resolve">,
  ) => {
    const { user } = await requireSession();
    assertSameOrigin(request);
    const { id } = parseInput(paramsSchema, await params);
    const body: unknown = await request.json().catch(() => null);
    const { quantity } = parseInput(resolutionSchema, body);

    return Response.json(await resolveLine(user, id, quantity), {
      headers: { "Cache-Control": "no-store" },
    });
  },
);
