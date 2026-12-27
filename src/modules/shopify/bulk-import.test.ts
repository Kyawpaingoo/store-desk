import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  CLIENT_SECRET,
  config,
  json,
  timeoutError,
} from "../../../tests/support/shopify-http";
import { readImportStatus, startImport } from "./bulk-import";
import { listLocations } from "./catalog-read";
import { readImportChunk } from "./import-chunk";
import type { ImportChunk } from "./shopify-client";
import { createTransport } from "./transport";

vi.mock("node:timers/promises", () => ({ setTimeout: async () => undefined }));

const RUN = "5b0f0a52-3f0a-4c53-9d3f-6a3b8f1f0c11";
const OPERATION = "gid://shopify/BulkOperation/7";
const URL_OF_FILE = "https://storage.googleapis.com/shopify-bucket/file?Signature=private";

type Body = { query: string; variables?: Record<string, unknown> };
type Download = (range: { from: number; to: number }) => Response | Error;

let graphql: Body[];
let downloads: { url: string; headers: Headers }[];
beforeEach(() => {
  graphql = [];
  downloads = [];
});
afterEach(() => vi.unstubAllGlobals());

const serve =
  (file: Buffer): Download =>
  ({ from, to }) =>
    new Response(new Uint8Array(file.subarray(from, to + 1)), {
      status: 206,
      headers: { "Content-Range": `bytes ${from}-${to}/${file.length}` },
    });

/** Answers are used in order, and the last one is repeated. */
function shopify(answers: ((body: Body) => unknown)[], files: Download[] = []) {
  const next = <T>(list: T[]) => {
    const item = list.length > 1 ? list.shift() : list[0];
    if (!item) throw new Error("The test sent an unexpected request.");
    return item;
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/admin/oauth/access_token")) {
      return json({ access_token: "token-1", expires_in: 86_399 });
    }
    if (url.endsWith("/graphql.json")) {
      const body = JSON.parse(String(init.body)) as Body;
      graphql.push(body);
      const answer = next(answers)(body);
      if (answer instanceof Error) throw answer;
      return answer instanceof Response ? answer : json({ data: answer });
    }
    const headers = new Headers(init.headers);
    downloads.push({ url, headers });
    const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(headers.get("Range") ?? "") ?? [];
    const answer = next(files)({ from: Number(from), to: Number(to) });
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return createTransport(config);
}

const operation = (change = {}) => () => ({
  bulkOperation: {
    status: "COMPLETED",
    errorCode: null,
    createdAt: "2026-12-27T12:50:44Z",
    completedAt: "2026-12-27T12:50:46Z",
    objectCount: "598",
    fileSize: "100",
    url: URL_OF_FILE,
    ...change,
  },
});

describe("starting", () => {
  const noneYet = () => ({ bulkOperations: { nodes: [] } });
  const started = (change = {}) => () => ({
    bulkOperationRunQuery: {
      bulkOperation: { id: OPERATION },
      userErrors: [],
      ...change,
    },
  });

  test("one query runs, marked with the run ID", async () => {
    const send = shopify([noneYet, started()]);

    expect(await startImport(send, RUN)).toEqual({
      status: "started",
      operationId: OPERATION,
    });
    expect(graphql[1]?.variables?.query).toMatch(
      new RegExp(`^# StockDesk run ${RUN}\\n\\s*query StockImport`),
    );
  });

  test("a repeated start returns the query of its run", async () => {
    const send = shopify([
      () => ({
        bulkOperations: {
          nodes: [
            { id: "gid://shopify/BulkOperation/8", query: "{ other }" },
            { id: OPERATION, query: `# StockDesk run ${RUN}\n{ any }` },
          ],
        },
      }),
    ]);

    expect(await startImport(send, RUN)).toEqual({
      status: "started",
      operationId: OPERATION,
    });
    expect(graphql).toHaveLength(1);
  });

  test("a start without an answer is unknown and not sent again", async () => {
    const send = shopify([noneYet, () => timeoutError()]);

    expect(await startImport(send, RUN)).toEqual({
      status: "unknown",
      reason: "timeout",
    });
    expect(graphql).toHaveLength(2);
  });

  test.each([
    ["OPERATION_IN_PROGRESS", { status: "busy" }],
    ["LIMIT_REACHED", { status: "busy" }],
    ["INVALID", { status: "rejected", code: "INVALID" }],
    [null, { status: "rejected", code: "no code" }],
  ])("the error %s", async (code, result) => {
    const send = shopify([
      noneYet,
      started({ bulkOperation: null, userErrors: [{ code }] }),
    ]);
    expect(await startImport(send, RUN)).toEqual(result);
  });

  test("access denied says how to switch bulk queries on", async () => {
    const send = shopify([
      noneYet,
      () =>
        json({
          data: { bulkOperationRunQuery: null },
          errors: [{ message: "No", extensions: { code: "ACCESS_DENIED" } }],
        }),
    ]);
    expect(await startImport(send, RUN)).toMatchObject({
      status: "access_denied",
      message: expect.stringMatching(/31 days.*Enable bulk queries/),
    });
  });

  test("a run ID that is not a UUID is refused", async () => {
    await expect(startImport(shopify([noneYet]), "a\n{ b }")).rejects.toThrow();
    expect(graphql).toHaveLength(0);
  });
});

test.each([
  [{ status: "CREATED" }, { status: "running", rowCount: 598 }],
  [{ status: "RUNNING" }, { status: "running", rowCount: 598 }],
  [{ status: "FAILED", errorCode: "TIMEOUT" }, { status: "failed", code: "TIMEOUT" }],
  [{ status: "CANCELING" }, { status: "cancelled" }],
  [{ status: "CANCELED" }, { status: "cancelled" }],
  [{ status: "EXPIRED", url: null }, { status: "expired" }],
  [{ url: null }, { status: "expired" }],
])("the operation %j is reported as %j", async (change, result) => {
  expect(await readImportStatus(shopify([operation(change)]), OPERATION)).toEqual(
    result,
  );
});

test("a completed status has its times and never the URL", async () => {
  expect(await readImportStatus(shopify([operation()]), OPERATION)).toEqual({
    status: "completed",
    startedAt: new Date("2026-12-27T12:50:44Z"),
    completedAt: new Date("2026-12-27T12:50:46Z"),
    rowCount: 598,
  });
});

test("an operation Shopify does not know is not found", async () => {
  const send = shopify([() => ({ bulkOperation: null })]);
  expect(await readImportStatus(send, OPERATION)).toEqual({ status: "not_found" });
});

describe("reading chunks", () => {
  const rows = Array.from({ length: 60 }, (_, index) => index + 1).flatMap(
    (number) => [
      {
        id: `gid://shopify/ProductVariant/${number}`,
        sku: number % 7 === 0 ? null : `ชา-${number}`,
        title: "Größe 🍵",
        product: { id: "gid://shopify/Product/1", title: "Café ชาไทย" },
        inventoryItem: {
          id: `gid://shopify/InventoryItem/${number}`,
          tracked: number % 5 !== 0,
        },
      },
      ...[1, 2, 3].slice(0, number % 4).map((location) => ({
        updatedAt: "2026-12-27T12:47:25Z",
        location: { id: `gid://shopify/Location/${location}` },
        quantities: [{ quantity: number * location }],
        __parentId: `gid://shopify/ProductVariant/${number}`,
      })),
    ],
  );
  const file = Buffer.from(
    rows.map((row, index) => `${JSON.stringify(row)}\n${index % 9 ? "" : "\n"}`).join(""),
  );
  const complete = operation({ fileSize: String(file.length) });
  const firstChunk = (send: ReturnType<typeof shopify>, position = 0) =>
    readImportChunk(send, OPERATION, position);

  async function readAll(limits: () => { maxRows: number; maxBytes: number }) {
    const send = shopify([complete], [serve(file)]);
    const variants: ImportChunk["variants"] = [];
    const levels: ImportChunk["levels"] = [];
    let chunks = 0;
    let position = 0;
    for (let done = false; !done; chunks += 1) {
      const chunk = await readImportChunk(send, OPERATION, position, limits());
      if (chunk.status !== "read") throw new Error(chunk.status);
      expect(chunk.position).toBeGreaterThan(position);
      variants.push(...chunk.variants);
      levels.push(...chunk.levels);
      ({ position, done } = chunk);
    }
    expect(position).toBe(file.length);
    return { variants, levels, chunks };
  }

  test("random chunk sizes always give the same rows", async () => {
    const whole = await readAll(() => ({ maxRows: 10_000, maxBytes: file.length }));
    expect(whole.chunks).toBe(1);
    expect(whole.variants).toHaveLength(60);
    expect(whole.variants.length + whole.levels.length).toBe(rows.length);

    let state = 20261227;
    const random = (min: number, max: number) => {
      state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
      return min + (state % (max - min + 1));
    };
    for (let round = 0; round < 40; round += 1) {
      const { chunks, ...result } = await readAll(() => ({
        maxRows: random(1, 40),
        maxBytes: random(400, 5000),
      }));
      expect(chunks).toBeGreaterThan(1);
      expect(result).toEqual({ variants: whole.variants, levels: whole.levels });
    }
  });

  test("the download gets a bounded range and no credentials", async () => {
    await firstChunk(shopify([complete], [serve(file)]));

    expect(downloads).toHaveLength(1);
    expect(Object.fromEntries(downloads[0]?.headers ?? [])).toEqual({
      range: `bytes=0-${file.length - 1}`,
      "accept-encoding": "identity",
    });
  });

  test("the end of the file needs no download", async () => {
    expect(await firstChunk(shopify([complete]), file.length)).toEqual({
      status: "read",
      variants: [],
      levels: [],
      position: file.length,
      fileSize: file.length,
      done: true,
    });
  });

  test("a store without variants is done at once", async () => {
    const empty = operation({ url: null, fileSize: null, objectCount: "0" });
    expect(await firstChunk(shopify([empty]))).toMatchObject({
      variants: [],
      position: 0,
      done: true,
    });
  });

  test("a running operation has nothing to read yet", async () => {
    const running = operation({ status: "RUNNING", url: null, objectCount: "3" });
    expect(await firstChunk(shopify([running]))).toEqual({
      status: "running",
      rowCount: 3,
    });
  });

  test.each([
    ["inside a line", 5, "Byte 5 is not the start of a line."],
    ["past the end", 1e9, "is past the end of the import file"],
  ])("a position %s is refused", async (_name, position, message) => {
    const send = shopify([complete], [serve(file)]);
    await expect(firstChunk(send, position)).rejects.toThrow(message);
  });

  test.each([-1, 1.5, NaN])("the position %s is refused", async (position) => {
    await expect(firstChunk(shopify([]), position)).rejects.toThrow("whole number");
  });

  const expiredUrl = () =>
    new Response("<Error><Code>ExpiredToken</Code></Error>", { status: 400 });

  test("an expired URL is replaced by the one Shopify gives next", async () => {
    const fresh = operation({
      fileSize: String(file.length),
      url: "https://storage.googleapis.com/new",
    });
    const send = shopify([complete, fresh], [expiredUrl, serve(file)]);

    expect(await firstChunk(send)).toMatchObject({ status: "read" });
    expect(downloads.map(({ url }) => url)).toEqual([
      URL_OF_FILE,
      "https://storage.googleapis.com/new",
    ]);
  });

  test("a file that stays expired is reported", async () => {
    const send = shopify([complete], [expiredUrl]);
    expect(await firstChunk(send)).toEqual({ status: "expired" });
    expect(downloads).toHaveLength(2);
  });

  test("a failed download is tried again, at most three times", async () => {
    const cutOff = ({ from, to }: { from: number; to: number }) =>
      new Response("short", {
        status: 206,
        headers: { "Content-Range": `bytes ${from}-${to}/${file.length}` },
      });
    const broken = () => new Response("", { status: 503 });

    const recovers = shopify([complete], [broken, cutOff, serve(file)]);
    expect(await firstChunk(recovers)).toMatchObject({ status: "read" });

    downloads.length = 0;
    await expect(firstChunk(shopify([complete], [broken]))).rejects.toMatchObject({
      reason: "server_error",
    });
    expect(downloads).toHaveLength(3);
  });

  test.each([
    ["ignores the range", () => new Response("everything"), "DOWNLOAD_HTTP_200"],
    ["redirects", () => new Response(null, { status: 302 }), "DOWNLOAD_HTTP_302"],
    ["refuses access", () => new Response("", { status: 403 }), "DOWNLOAD_HTTP_403"],
    ["has another size", serve(Buffer.alloc(9)), "IMPORT_FILE_INVALID"],
  ])("a download that %s is an error", async (_name, answer, code) => {
    await expect(
      firstChunk(shopify([complete], [answer as Download])),
    ).rejects.toMatchObject({ code, reason: null });
    expect(downloads).toHaveLength(1);
  });

  test.each([
    "http://storage.googleapis.com/a",
    "https://storage.googleapis.com.example.com/a",
    "https://storage.googleapis.com:8443/a",
    "https://storage.googleapis.com@example.com/a",
    "https://user@storage.googleapis.com/a",
    "https://169.254.169.254/a",
    "not a url",
  ])("nothing is downloaded from %s", async (url) => {
    const send = shopify([operation({ url, fileSize: "10" })]);
    await expect(firstChunk(send)).rejects.toMatchObject({
      code: "DOWNLOAD_HOST_REFUSED",
    });
    expect(downloads).toHaveLength(0);
  });

  test("an error never holds the signed URL or the secret", async () => {
    const failure = () => new TypeError(`fetch failed: ${URL_OF_FILE}`);
    const error: unknown = await firstChunk(shopify([complete], [failure])).catch(
      (reason: unknown) => reason,
    );
    const text = `${String(error)} ${JSON.stringify(error)}`;
    expect(text).toContain("could not be reached");
    expect(text).not.toMatch(new RegExp(`Signature|private|${CLIENT_SECRET}`));
  });
});

test("locations are read page by page with their state", async () => {
  const page = (number: number, isActive: boolean, endCursor: string | null) => () => ({
    locations: {
      pageInfo: { hasNextPage: endCursor !== null, endCursor },
      nodes: [
        { id: `gid://shopify/Location/${number}`, name: `Shop ${number}`, isActive },
      ],
    },
  });
  const send = shopify([page(1, true, "next"), page(2, false, null)]);

  expect(await listLocations(send)).toEqual([
    { id: "gid://shopify/Location/1", name: "Shop 1", active: true },
    { id: "gid://shopify/Location/2", name: "Shop 2", active: false },
  ]);
  expect(graphql.map(({ variables }) => variables)).toEqual([
    { after: null },
    { after: "next" },
  ]);
});
