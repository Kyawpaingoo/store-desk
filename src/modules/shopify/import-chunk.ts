import "server-only";
import { setTimeout as sleep } from "node:timers/promises";
import { type ResultFile, readImport } from "./bulk-import";
import { getRange } from "./http";
import { MAX_CHUNK_ROWS, invalidFile, readImportRows } from "./import-rows";
import type { ImportChunk, UnfinishedImport } from "./shopify-client";
import { ShopifyError } from "./shopify-error";
import type { ShopifyTransport } from "./transport";

// The host in Shopify's docs, and the one the staging store returned.
const DOWNLOAD_HOST = "storage.googleapis.com";
const MAX_CHUNK_BYTES = 256 * 1024;
const MAX_DOWNLOADS = 3;
const RETRY_WAIT_MS = 1000;
const NEWLINE = 0x0a;

export interface ChunkLimits {
  maxRows: number;
  maxBytes: number;
}

export async function readImportChunk(
  send: ShopifyTransport,
  operationId: string,
  position: number,
  limits: ChunkLimits = { maxRows: MAX_CHUNK_ROWS, maxBytes: MAX_CHUNK_BYTES },
): Promise<ImportChunk | UnfinishedImport> {
  if (!Number.isSafeInteger(position) || position < 0) {
    throw new Error("The import position must be a whole number from 0.");
  }

  let downloads = 0;
  // Shopify may sign a new URL, so a refused one is read again once.
  for (let reads = 1; reads <= 2; reads += 1) {
    const result = await readImport(send, operationId);
    if (!("file" in result)) return result;

    const { file } = result;
    const fileSize = file?.size ?? 0;
    if (position > fileSize) {
      throw invalidFile(
        `The position ${position} is past the end of the import file, ${fileSize}.`,
      );
    }
    if (!file || position === fileSize) {
      const nothing = { variants: [], levels: [] };
      return { status: "read", ...nothing, position, fileSize, done: true };
    }

    const bytes = await downloadWithRetries(file);
    if (bytes) {
      return readImportRows(bytes, {
        position,
        fileSize,
        maxRows: limits.maxRows,
      });
    }
  }
  return { status: "expired" };

  async function downloadWithRetries(file: NonNullable<ResultFile>) {
    for (;;) {
      downloads += 1;
      try {
        return await downloadLines(file, position, limits.maxBytes);
      } catch (error) {
        const temporary = error instanceof ShopifyError && error.reason;
        if (!temporary || downloads >= MAX_DOWNLOADS) throw error;
        await sleep(RETRY_WAIT_MS * downloads);
      }
    }
  }
}

/** Null when the URL has expired. */
async function downloadLines(
  { url, size }: NonNullable<ResultFile>,
  position: number,
  maxBytes: number,
): Promise<Uint8Array | null> {
  assertShopifyDownload(url);
  // The byte before the position shows whether it really is the start of a line.
  const from = Math.max(position - 1, 0);
  const to = Math.min(position + maxBytes, size) - 1;

  const bytes = await getRange(url, { from, to }, async (response) => {
    if (response.status !== 206) {
      // An error is a short document, but a 200 is the whole file.
      if (response.ok) await response.body?.cancel();
      const text = response.ok ? "" : await response.text();
      return refusal(response.status, text);
    }
    if (response.headers.get("Content-Range") !== `bytes ${from}-${to}/${size}`) {
      await response.body?.cancel();
      throw invalidFile("The import file does not have the size Shopify reported.");
    }
    return new Uint8Array(await response.arrayBuffer());
  });
  if (!bytes) return null;

  if (bytes.length !== to - from + 1) {
    throw new ShopifyError("NETWORK", "The download was cut off.", {
      reason: "network",
    });
  }
  if (position === 0) return bytes;
  if (bytes[0] !== NEWLINE) {
    throw invalidFile(`Byte ${position} is not the start of a line.`);
  }
  return bytes.subarray(1);
}

function assertShopifyDownload(value: string) {
  const url = URL.parse(value);
  if (
    url?.protocol !== "https:" ||
    url.host !== DOWNLOAD_HOST ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new ShopifyError(
      "DOWNLOAD_HOST_REFUSED",
      "Shopify returned a download address StockDesk does not trust.",
    );
  }
}

function refusal(status: number, text: string): null {
  const expired =
    status === 404 ||
    status === 410 ||
    (status === 400 && text.includes("<Code>ExpiredToken</Code>"));
  if (expired) return null;

  const temporary = status === 408 || status === 429 || status >= 500;
  throw new ShopifyError(
    `DOWNLOAD_HTTP_${status}`,
    `The import file download answered ${status}.`,
    temporary ? { reason: "server_error" } : {},
  );
}
