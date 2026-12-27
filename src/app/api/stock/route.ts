import { parseInput } from "@/lib/errors";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import { getStockPage } from "@/modules/stock/stock-grid";
import { stockQuerySchema } from "@/modules/stock/stock-query";

export const GET = handleRoute(async (request) => {
  await requireSession();

  const { searchParams } = new URL(request.url);
  const query = parseInput(stockQuerySchema, Object.fromEntries(searchParams));

  return Response.json(await getStockPage(query), {
    headers: { "Cache-Control": "no-store" },
  });
});
