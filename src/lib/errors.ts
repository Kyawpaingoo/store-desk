import type { z } from "zod";

export interface ErrorBody {
  error: { code: string; message: string; fields: Record<string, string> };
}

export function errorResponse(
  status: number,
  error: ErrorBody["error"],
  headers = new Headers(),
) {
  headers.set("Cache-Control", "no-store");
  const { code, message, fields } = error;
  const body: ErrorBody = { error: { code, message, fields } };
  return Response.json(body, { status, headers });
}

export class AppError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 500 | 503,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = "AppError";
  }

  toResponse() {
    return errorResponse(this.status, this);
  }
}

export function parseInput<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    fields[issue.path.join(".")] ??= issue.message;
  }
  throw new AppError(
    400,
    "INVALID_INPUT",
    "Some values are not valid.",
    fields,
  );
}
