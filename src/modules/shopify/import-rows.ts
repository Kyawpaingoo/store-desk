import "server-only";
import { parseJson } from "./http";
import { parseImportRow } from "./inventory-read";
import type { ImportChunk } from "./shopify-client";
import { ShopifyError } from "./shopify-error";

export const MAX_CHUNK_ROWS = 500;

const NEWLINE = 0x0a;

/** Reads the whole lines in `bytes`, which begin at `position` in a file of `fileSize` bytes. */
export function readImportRows(
  bytes: Uint8Array,
  {
    position,
    fileSize,
    maxRows = MAX_CHUNK_ROWS,
  }: { position: number; fileSize: number; maxRows?: number },
): ImportChunk {
  const variants: ImportChunk["variants"] = [];
  const levels: ImportChunk["levels"] = [];
  const parentIds = new Set<string>();
  const reachesEnd = position + bytes.length === fileSize;
  let offset = 0;

  while (offset < bytes.length && variants.length + levels.length < maxRows) {
    const newline = bytes.indexOf(NEWLINE, offset);
    if (newline === -1 && !reachesEnd) break;

    const lineEnd = newline === -1 ? bytes.length : newline;
    // The bytes are split before they are decoded, so no character is ever cut in two.
    const text = decode(bytes.subarray(offset, lineEnd)).trim();
    if (text !== "") {
      const row = parseImportRow(parseJson(text));
      if (!row) throw unreadableLine(position + offset);
      if ("variant" in row) {
        // Shopify promises that parents come first, but not that children follow directly.
        // https://shopify.dev/docs/apps/build/apis/graphql-admin/bulk-operations/queries#the-jsonl-data-format
        if (parentIds.has(row.variant.variantId)) {
          throw invalidFile("A stock level came before its variant.");
        }
        variants.push(row.variant);
      } else {
        parentIds.add(row.level.variantId);
        levels.push(row.level);
      }
    }
    offset = newline === -1 ? lineEnd : newline + 1;
  }

  if (offset === 0 && bytes.length > 0) throw unreadableLine(position);
  return {
    status: "read",
    variants,
    levels,
    position: position + offset,
    fileSize,
    done: position + offset === fileSize,
  };
}

export function invalidFile(message: string) {
  return new ShopifyError("IMPORT_FILE_INVALID", message);
}

function unreadableLine(position: number) {
  return invalidFile(
    `The line at byte ${position} of the import file is cut off or not readable.`,
  );
}

function decode(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return "invalid";
  }
}
