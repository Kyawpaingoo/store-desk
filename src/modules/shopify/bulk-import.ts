import "server-only";
import { z } from "zod";
import { graphql } from "./graphql-document";
import { IMPORT_QUERY } from "./inventory-read";
import type {
  ImportStatus,
  StartImportResult,
  UnfinishedImport,
} from "./shopify-client";
import { ShopifyError, unreadableResponse } from "./shopify-error";
import type { ShopifyTransport } from "./transport";

export const BULK_QUERIES_OFF_MESSAGE =
  "Shopify refused the bulk query. Bulk queries are probably switched off for the app, which Shopify does after 31 days without one. In the Dev Dashboard, open the app, then Settings, then Access requests, and select Enable bulk queries. If they are already on, check that the app has all its scopes.";

const START_BULK_QUERY = graphql`
  mutation StartBulkQuery($query: String!) {
    bulkOperationRunQuery(query: $query, groupObjects: false) {
      bulkOperation {
        id
      }
      userErrors {
        code
      }
    }
  }
`;

const RECENT_BULK_QUERIES = graphql`
  query RecentBulkQueries {
    bulkOperations(first: 50, query: "operation_type:query") {
      nodes {
        id
        query
      }
    }
  }
`;

const BULK_OPERATION = graphql`
  query BulkOperation($id: ID!) {
    bulkOperation(id: $id) {
      status
      errorCode
      createdAt
      completedAt
      objectCount
      fileSize
      url
    }
  }
`;

const operationIdSchema = z
  .string()
  .regex(/^gid:\/\/shopify\/BulkOperation\/\d+$/);

const startSchema = z.object({
  bulkOperationRunQuery: z.object({
    bulkOperation: z.object({ id: operationIdSchema }).nullable(),
    userErrors: z.array(z.object({ code: z.string().nullable() })),
  }),
});

const recentSchema = z.object({
  bulkOperations: z.object({
    nodes: z.array(z.object({ id: operationIdSchema, query: z.string() })),
  }),
});

// Shopify sends 64-bit numbers as text.
const countSchema = z.string().regex(/^\d+$/).transform(Number).pipe(z.int());

const operationSchema = z.object({
  bulkOperation: z
    .object({
      status: z.enum([
        "CREATED",
        "RUNNING",
        "COMPLETED",
        "FAILED",
        "CANCELING",
        "CANCELED",
        "EXPIRED",
      ]),
      errorCode: z.string().nullable(),
      createdAt: z.iso.datetime(),
      completedAt: z.iso.datetime().nullable(),
      objectCount: countSchema,
      fileSize: countSchema.nullable(),
      url: z.string().nullable(),
    })
    .nullable(),
});

/** Null when the query found no rows, because Shopify then makes no file. */
export type ResultFile = { url: string; size: number } | null;

export async function startImport(
  send: ShopifyTransport,
  runId: string,
): Promise<StartImportResult> {
  // Shopify allows five bulk queries at once and has no idempotency key for them. It returns
  // the query text as it was sent, so a comment in it identifies the run.
  const marker = `# StockDesk run ${z.uuid().parse(runId)}\n`;

  try {
    const { data: recent } = await send({
      document: RECENT_BULK_QUERIES,
      schema: recentSchema,
      kind: "read",
    });
    const earlier = recent.bulkOperations.nodes.find(({ query }) =>
      query.startsWith(marker),
    );
    if (earlier) return { status: "started", operationId: earlier.id };

    const { data } = await send({
      document: START_BULK_QUERY,
      variables: { query: marker + IMPORT_QUERY },
      schema: startSchema,
      kind: "write",
    });
    return startResult(data.bulkOperationRunQuery);
  } catch (error) {
    if (!(error instanceof ShopifyError)) throw error;
    if (error.reason) return { status: "unknown", reason: error.reason };
    if (error.code === "ACCESS_DENIED") {
      return { status: "access_denied", message: BULK_QUERIES_OFF_MESSAGE };
    }
    return { status: "rejected", code: error.code };
  }
}

function startResult({
  bulkOperation,
  userErrors,
}: z.output<typeof startSchema>["bulkOperationRunQuery"]): StartImportResult {
  const [error] = userErrors;
  if (error) {
    return error.code === "OPERATION_IN_PROGRESS" ||
      error.code === "LIMIT_REACHED"
      ? { status: "busy" }
      : { status: "rejected", code: error.code ?? "no code" };
  }
  if (!bulkOperation) {
    return { status: "unknown", reason: "unreadable_response" };
  }
  return { status: "started", operationId: bulkOperation.id };
}

export async function readImportStatus(
  send: ShopifyTransport,
  operationId: string,
): Promise<ImportStatus> {
  const result = await readImport(send, operationId);
  return "file" in result ? result.completed : result;
}

/** The signed URL stays inside this module, because anyone who has it can read the file. */
export async function readImport(
  send: ShopifyTransport,
  operationId: string,
): Promise<
  | UnfinishedImport
  | {
      completed: Extract<ImportStatus, { status: "completed" }>;
      file: ResultFile;
    }
> {
  const { data } = await send({
    document: BULK_OPERATION,
    variables: { id: operationIdSchema.parse(operationId) },
    schema: operationSchema,
    kind: "read",
  });
  const operation = data.bulkOperation;
  if (!operation) return { status: "not_found" };

  const { status, errorCode, createdAt, completedAt, fileSize, url } =
    operation;
  const rowCount = operation.objectCount;
  switch (status) {
    case "CREATED":
    case "RUNNING":
      return { status: "running", rowCount };
    case "FAILED":
      return { status: "failed", code: errorCode ?? "no code" };
    case "CANCELING":
    case "CANCELED":
      return { status: "cancelled" };
    case "EXPIRED":
      return { status: "expired" };
    case "COMPLETED":
      break;
  }

  if (url === null && rowCount > 0) return { status: "expired" };
  if (!completedAt || (url !== null && fileSize === null)) {
    throw unreadableResponse();
  }
  return {
    completed: {
      status: "completed",
      startedAt: new Date(createdAt),
      completedAt: new Date(completedAt),
      rowCount,
    },
    file: url === null || fileSize === null ? null : { url, size: fileSize },
  };
}
