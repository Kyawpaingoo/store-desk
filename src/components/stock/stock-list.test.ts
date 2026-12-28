import { afterEach, describe, expect, test, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import type { StockRow } from "@/modules/stock/stock-query";
import { NETWORK_ERROR } from "@/components/request";
import { loadAllStock, stockListOptions } from "./stock-list";
import type { StockView } from "./stock-view";

const row = (variantId: string, available = 1): StockRow => ({
  variantId,
  sku: variantId,
  productTitle: "Shirt",
  variantTitle: "M",
  tracked: true,
  available,
  lastSyncedAt: null,
});

describe("loadAllStock", () => {
  test("follows the cursor to the end", async () => {
    const loadPart = vi
      .fn()
      .mockResolvedValueOnce({ rows: [row("a"), row("b")], nextCursor: "1" })
      .mockResolvedValueOnce({ rows: [row("c")], nextCursor: null });
    const rows = await loadAllStock(loadPart);
    expect(rows.map(({ variantId }) => variantId)).toEqual(["a", "b", "c"]);
    expect(loadPart.mock.calls).toEqual([[undefined], ["1"]]);
  });

  test("shows a repeated variant once, with its newest values", async () => {
    const loadPart = vi
      .fn()
      .mockResolvedValueOnce({ rows: [row("a", 1), row("b")], nextCursor: "1" })
      .mockResolvedValueOnce({ rows: [row("a", 9), row("c")], nextCursor: null });
    expect(await loadAllStock(loadPart)).toEqual([row("a", 9), row("b"), row("c")]);
  });
});

describe("loading the list", () => {
  const view: StockView = {
    location: "l1",
    search: "",
    maxQuantity: 5,
    sort: "product",
    direction: "asc",
  };
  const load = () =>
    new QueryClient().query({
      ...stockListOptions(view),
      retry: false,
    });

  afterEach(() => vi.unstubAllGlobals());

  test("requests the view and returns its rows", async () => {
    const page = { rows: [row("a")], nextCursor: null };
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe("/api/stock?location=l1&maxQuantity=5");
      return Response.json(page);
    });
    vi.stubGlobal("fetch", fetchMock);

    expect(await load()).toEqual([row("a")]);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  test("keeps the status and code of an API error", async () => {
    const error = { code: "INVALID_CURSOR", message: "", fields: {} };
    vi.stubGlobal("fetch", async () =>
      Response.json({ error }, { status: 400 }),
    );
    await expect(load()).rejects.toMatchObject({
      status: 400,
      code: "INVALID_CURSOR",
    });
  });

  test("an error page that is not JSON still gives the status", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html>", { status: 502 }));
    await expect(load()).rejects.toMatchObject({ status: 502 });
  });

  test("a failed connection is a network error", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("failed")));
    await expect(load()).rejects.toMatchObject({ code: NETWORK_ERROR });
  });
});
