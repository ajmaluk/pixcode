import type http from "node:http";
import { Readable } from "node:stream";

/**
 * When the adapter sends a request by itself (proxy, custom CA, public network DNS verification), it passes Node's `IncomingMessage` to the upper layer's only entrance.
 * (docs/design/v2/model/http-proxy.md "Behavior").
 *
 * Reason for repair (actual measurement on 2026-09-29): Both adapters are directly in the callback of `http.request`
 * `new Response(stream, { status })`. WHATWG `Response` only accepts 200–599, 204 / 205 / 304, and the main text is not allowed;
 * LinkedIn responded 999 to the crawler, the constructor threw RangeError in the callback, no one could catch it, and the agent process responded with uncaughtException
 * Exit, the session in the same workspace and run are terminated together. So: the status code is read out as it is, and the status without text is not given to the stream. Can it be changed to
 * `Response` is judged independently by {@link toWebResponse} and fails with ordinary reject.
 */

/** Null body status of Fetch specification: These responses have no body, and `Response` is not allowed to attach body to them. */
const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([101, 103, 204, 205, 304]);
/** `Response` can represent the status code range (including both ends). */
const MIN_WEB_RESPONSE_STATUS = 200;
const MAX_WEB_RESPONSE_STATUS = 599;
/** When Node does not give a status code (theoretically it will not), it will be treated as a gateway error, which is consistent with the previous policy. */
const MISSING_STATUS = 502;

export const UNSUPPORTED_HTTP_STATUS_CODE = "PIXCODE_UNSUPPORTED_HTTP_STATUS";

/** The response is read as is: the status code is not trimmed, and the body is a stream (the status without body is `null`). */
export interface IncomingResponse {
  status: number;
  statusText: string;
  headers: Headers;
  body: ReadableStream<Uint8Array> | null;
}

/**
 * `Response` cannot represent the status code. Shape follows native fetch's network failure (`TypeError`), callers distinguished by error code rather than text.
 */
export class UnsupportedHttpStatusError extends TypeError {
  readonly code = UNSUPPORTED_HTTP_STATUS_CODE;

  constructor(readonly status: number) {
    super(
      `HTTP response status ${status} is outside ${MIN_WEB_RESPONSE_STATUS}-${MAX_WEB_RESPONSE_STATUS} and cannot be returned as a fetch Response`,
    );
  }
}

export function readIncomingResponse(message: http.IncomingMessage): IncomingResponse {
  const status = message.statusCode ?? MISSING_STATUS;
  const headers = new Headers();
  for (const [name, value] of Object.entries(message.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item);
    } else if (value !== undefined) {
      headers.append(name, String(value));
    }
  }
  const nullBody = NULL_BODY_STATUSES.has(status);
  // In the no-text state, the message can still be read before the socket can return to the connection pool.
  if (nullBody) message.resume();
  return {
    body: nullBody ? null : (Readable.toWeb(message) as ReadableStream<Uint8Array>),
    headers,
    status,
    statusText: message.statusMessage ?? "",
  };
}

/** Handed to the caller that only recognizes `Response` (proxy-aware fetch); if the status code cannot be expressed, {@link UnsupportedHttpStatusError} will be thrown. */
export function toWebResponse(incoming: IncomingResponse): Response {
  if (incoming.status < MIN_WEB_RESPONSE_STATUS || incoming.status > MAX_WEB_RESPONSE_STATUS) {
    throw new UnsupportedHttpStatusError(incoming.status);
  }
  return new Response(incoming.body, {
    headers: incoming.headers,
    status: incoming.status,
    statusText: incoming.statusText,
  });
}
