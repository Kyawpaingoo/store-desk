import type { z } from "zod";
import {
  stockQuerySchema,
  type StockLocation,
  type StockQuery,
} from "@/modules/stock/stock-query";

export type StockView = Omit<StockQuery, "cursor">;

type ReadParam = (name: string) => string | string[] | null | undefined;

const { shape } = stockQuerySchema;
const defaults = {
  search: shape.search.parse(undefined),
  sort: shape.sort.parse(undefined),
  direction: shape.direction.parse(undefined),
};

/** Values in the address that are not valid fall back to their default. */
export function readStockView(
  readParam: ReadParam,
  locations: StockLocation[],
): StockView {
  const read = (name: string) => [readParam(name)].flat()[0] ?? undefined;

  return {
    location: read("location") || (locations[0]?.id ?? ""),
    search: valueOr(shape.search, read("search"), defaults.search),
    maxQuantity: valueOr(shape.maxQuantity, read("maxQuantity"), undefined),
    sort: valueOr(shape.sort, read("sort"), defaults.sort),
    direction: valueOr(shape.direction, read("direction"), defaults.direction),
  };
}

function valueOr<Value>(
  schema: z.ZodType<Value>,
  input: string | undefined,
  fallback: Value,
) {
  const result = schema.safeParse(input);
  return result.success ? result.data : fallback;
}

/** The page address and the API use the same names and the same defaults. */
export function stockViewParams(view: StockView) {
  const params = new URLSearchParams();
  // Always written, so a shared link keeps its location when the first location changes.
  params.set("location", view.location);
  if (view.search !== defaults.search) params.set("search", view.search);
  if (view.maxQuantity !== undefined) {
    params.set("maxQuantity", String(view.maxQuantity));
  }
  if (view.sort !== defaults.sort) params.set("sort", view.sort);
  if (view.direction !== defaults.direction) {
    params.set("direction", view.direction);
  }
  return params;
}

export const GRID_PAGE_SIZE = 50;

const EDITED_PARAM = "edited";
const PAGE_PARAM = "page";

/** Only in the page address. The server does not know the edits. */
export function readEditedOnly(readParam: ReadParam) {
  return readParam(EDITED_PARAM) === "1";
}

/** Only in the page address. The grid shows the last page when this one does not exist. */
export function readPage(readParam: ReadParam) {
  const value = readParam(PAGE_PARAM);
  return typeof value === "string" && /^[1-9]\d{0,5}$/.test(value)
    ? Number(value)
    : 1;
}

export function stockPageParams(
  view: StockView,
  editedOnly: boolean,
  page = 1,
) {
  const params = stockViewParams(view);
  if (editedOnly) params.set(EDITED_PARAM, "1");
  if (page > 1) params.set(PAGE_PARAM, String(page));
  return params;
}

export function hasStockFilters({ search, maxQuantity }: StockView) {
  return search !== "" || maxQuantity !== undefined;
}
