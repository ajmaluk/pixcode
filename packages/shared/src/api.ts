export interface ApiRequestInit extends RequestInit {
  timeoutMs?: number;
  /** Non-login verification requests such as association completion handle 401 themselves and must not trigger global logout. */
  authFailurePolicy?: "caller-handled";
}

export interface ApiClient {
  request(input: string | URL, init?: ApiRequestInit): Promise<Response>;
}

/** Only validates request header characters, not Token identity; empty values or illegal characters do not generate Authorization. */
export function toBearerAuthorization(token: string | null | undefined): string | null {
  const value = token?.trim();
  return value && /^[\x21-\x7e]+$/.test(value) ? `Bearer ${value}` : null;
}

export type PixCodeJwtTokenResolver = () =>
  | string
  | null
  | undefined
  | Promise<string | null | undefined>;

/** Config allows anonymous reading; unreadable or malformed credentials must not block config or expose raw exceptions. */
export async function resolveOptionalPixCodeAuthorization(
  resolveToken?: PixCodeJwtTokenResolver,
): Promise<string | null> {
  try {
    return toBearerAuthorization(await resolveToken?.());
  } catch {
    return null;
  }
}

export interface ApiErrorOptions {
  message: string;
  url: string;
  method?: string;
  status?: number;
  responseHeaders?: Record<string, string>;
  cause?: unknown;
}

export class ApiError extends Error {
  readonly url: string;
  readonly method: string;
  readonly status?: number;
  readonly responseHeaders?: Record<string, string>;

  constructor(options: ApiErrorOptions) {
    super(options.message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ApiError";
    this.url = options.url;
    this.method = (options.method ?? "GET").toUpperCase();
    this.status = options.status;
    this.responseHeaders = options.responseHeaders;
  }
}
