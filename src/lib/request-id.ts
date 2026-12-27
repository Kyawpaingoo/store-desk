export const REQUEST_ID_HEADER = "x-request-id";

export function requestIdFrom(headers: Headers) {
  return headers.get(REQUEST_ID_HEADER) ?? crypto.randomUUID();
}
