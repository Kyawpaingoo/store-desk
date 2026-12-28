import { parseInput } from "@/lib/errors";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import {
  type VariantSearchAnswer,
  variantSearchSchema,
} from "@/modules/purchasing/supplier";
import { searchVariants } from "@/modules/purchasing/variant-search";

export const GET = handleRoute(async (request) => {
  await requireSession();

  const { searchParams } = new URL(request.url);
  const { search } = parseInput(
    variantSearchSchema,
    Object.fromEntries(searchParams),
  );

  const answer: VariantSearchAnswer = { variants: await searchVariants(search) };
  return Response.json(answer, { headers: { "Cache-Control": "no-store" } });
});
