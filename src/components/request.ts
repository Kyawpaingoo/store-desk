import type { ErrorBody } from "@/lib/errors";

export class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** What is wrong with each input, by its name. */
    readonly fields: Record<string, string> = {},
  ) {
    super(`Request failed with ${code}.`);
    this.name = "RequestError";
  }
}

export const NETWORK_ERROR = "NETWORK_ERROR";

export function isTemporaryError(error: Error) {
  return (
    error instanceof RequestError &&
    (error.code === NETWORK_ERROR || error.status >= 500)
  );
}

/** False when calling again cannot help until the user or the setup changes something. */
export function canRetry(error: Error) {
  if (!(error instanceof RequestError)) return false;
  if (error.code === "SHOPIFY_NOT_CONNECTED") return false;
  return isTemporaryError(error) || error.status === 429;
}

export async function requestJson<Answer>(
  url: string,
  init?: RequestInit,
): Promise<Answer> {
  const response = await fetch(url, init).catch(throwNetworkError);
  if (!response.ok) {
    const { code, fields } = await readError(response);
    throw new RequestError(response.status, code, fields);
  }
  if (response.status === 204) return undefined as Answer;
  // The connection can also break while the body arrives.
  return (await response.json().catch(throwNetworkError)) as Answer;
}

function throwNetworkError(): never {
  throw new RequestError(0, NETWORK_ERROR);
}

async function readError(response: Response) {
  try {
    const { code, fields } = ((await response.json()) as ErrorBody).error;
    return { code, fields };
  } catch {
    return { code: "UNKNOWN", fields: {} };
  }
}
