import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

const LOCALHOST = "127.0.0.1";
const SUCCESS_TITLE = "Connected to PixCode";
const SUCCESS_MESSAGE =
  "Authorization complete. You can close this window and return to PixCode.";
const FAILURE_TITLE = "Authorization Failed";
const FAILURE_MESSAGE =
  "Authorization did not complete. You can close this window and return to PixCode to try again.";
const DENIED_MESSAGE =
  "Authorization was cancelled. You can close this window and return to PixCode.";
const NOT_FOUND_MESSAGE =
  "This authorization callback URL is invalid or has expired. You can close this window and return to PixCode.";

/** The stable error code used by the authorization server when returning `error` according to RFC 6749 §4.1.2.1. */
export const MCP_OAUTH_CALLBACK_DENIED_ERROR_CODE = "MCP_OAUTH_CALLBACK_DENIED";

export interface McpOAuthCallbackDeniedError extends Error {
  code: typeof MCP_OAUTH_CALLBACK_DENIED_ERROR_CODE;
  oauthError: string;
  oauthErrorDescription?: string;
}

function createCallbackDeniedError(
  oauthError: string,
  oauthErrorDescription: string | null,
): McpOAuthCallbackDeniedError {
  // Do not rely on error text for process judgment: the caller distinguishes "user rejection" and timeout based on the code/oauthError structured field.
  const error = new Error(
    `OAuth authorization was rejected by the authorization server: ${oauthError}`,
  ) as McpOAuthCallbackDeniedError;
  error.code = MCP_OAUTH_CALLBACK_DENIED_ERROR_CODE;
  error.oauthError = oauthError;
  if (oauthErrorDescription) error.oauthErrorDescription = oauthErrorDescription;
  return error;
}

export interface LocalhostOAuthCallback {
  code: string;
  url: string;
}

export interface LocalhostOAuthCallbackServer {
  callbackPath: string;
  callbackUrl: string;
  close(): Promise<void>;
  waitForCallback(): Promise<LocalhostOAuthCallback>;
}

export async function createLocalhostOAuthCallbackServer(input: {
  callbackPath: string;
  state: string;
}): Promise<LocalhostOAuthCallbackServer> {
  let resolveCallback: (value: LocalhostOAuthCallback) => void = () => undefined;
  let rejectCallback: (error: Error) => void = () => undefined;
  let settled = false;
  const callbackPromise = new Promise<LocalhostOAuthCallback>((resolve, reject) => {
    resolveCallback = resolve;
    rejectCallback = reject;
  });

  const server = createServer((request, response) => {
    try {
      const requestUrl = new URL(request.url ?? "/", `http://${LOCALHOST}`);
      if (requestUrl.pathname !== input.callbackPath) {
        writeHtml(response, 404, {
          ok: false,
          title: FAILURE_TITLE,
          message: NOT_FOUND_MESSAGE,
        });
        return;
      }

      // If the state does not match, the callback promise of this transaction will be rejected in the past. Concurrent authorization transactions,
      // Any old authorization URL or prefetch request remaining in the browser will hit this listener; an unfamiliar state can make
      // The correct callback arriving subsequently never succeeds again. Now just return 400 and continue to wait for the callback of this state.
      const state = requestUrl.searchParams.get("state") ?? "";
      if (state !== input.state) {
        writeHtml(response, 400, {
          ok: false,
          title: FAILURE_TITLE,
          message: FAILURE_MESSAGE,
        });
        return;
      }

      // The state match indicates that this is indeed the authorization response for this transaction. When the user clicks "Reject", the authorization server replies
      // error=access_denied, in the past it had to wait until the caller timed out before failing; now it is settled immediately.
      const oauthError = requestUrl.searchParams.get("error");
      if (oauthError) {
        writeHtml(response, 400, {
          ok: false,
          title: oauthError === "access_denied" ? "Authorization Cancelled" : FAILURE_TITLE,
          message: oauthError === "access_denied" ? DENIED_MESSAGE : FAILURE_MESSAGE,
        });
        if (!settled) {
          settled = true;
          rejectCallback(
            createCallbackDeniedError(
              oauthError,
              requestUrl.searchParams.get("error_description"),
            ),
          );
        }
        return;
      }

      const code =
        requestUrl.searchParams.get("authCode") ?? requestUrl.searchParams.get("code") ?? "";
      if (!code) {
        // The state matches but there is neither code nor error: the authorization response is illegal, this transaction cannot succeed, and fails directly.
        // The remaining authorization window is not consumed.
        writeHtml(response, 400, {
          ok: false,
          title: FAILURE_TITLE,
          message: FAILURE_MESSAGE,
        });
        if (!settled) {
          settled = true;
          rejectCallback(new Error("OAuth callback is missing an authorization code."));
        }
        return;
      }

      writeHtml(response, 200, {
        ok: true,
        title: SUCCESS_TITLE,
        message: SUCCESS_MESSAGE,
      });
      if (!settled) {
        settled = true;
        resolveCallback({
          code,
          url: requestUrl.toString(),
        });
      }
    } catch (error) {
      writeHtml(response, 500, {
        ok: false,
        title: FAILURE_TITLE,
        message: FAILURE_MESSAGE,
      });
      if (!settled) {
        settled = true;
        rejectCallback(error instanceof Error ? error : new Error(String(error)));
      }
    }
  });

  // Limit keep-alive and proactively disconnect idle connections: After completing the OAuth callback, the browser will often keep the TCP connection alive or request /favicon.ico incidentally.
  // If the port is not closed explicitly, server.close() will be blocked in finally for a long time, resulting in the inability to return in time to establish the MCP connection after OAuth is completed.
  server.keepAliveTimeout = 1_000;
  server.headersTimeout = 5_000;

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, LOCALHOST, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address();
  if (!isAddressInfo(address)) {
    await closeServer(server);
    throw new Error("Unable to resolve localhost callback server address.");
  }

  const callbackUrl = `http://${LOCALHOST}:${address.port}${input.callbackPath}`;
  return {
    callbackPath: input.callbackPath,
    callbackUrl,
    close: async () => {
      await closeServer(server);
    },
    waitForCallback: () => callbackPromise,
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderOAuthCallbackHtml(input: {
  ok: boolean;
  title: string;
  message: string;
}): string {
  const title = escapeHtml(input.title);
  const message = escapeHtml(input.message);
  const statusLabel = input.ok ? "Connected" : "Action Needed";
  const badgeBg = input.ok ? "rgba(16, 185, 129, 0.14)" : "rgba(239, 68, 68, 0.14)";
  const badgeColor = input.ok ? "#10b981" : "#ef4444";
  const iconSvg = input.ok
    ? `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`
    : `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} — PixCode</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f6f7f9;
      --card: #ffffff;
      --border: rgba(15, 23, 42, 0.09);
      --text: #0f172a;
      --muted: #475569;
      --subtle: #64748b;
      --pill-bg: rgba(15, 23, 42, 0.05);
      --shadow: 0 18px 50px rgba(15, 23, 42, 0.08);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0b0d11;
        --card: #14171f;
        --border: rgba(255, 255, 255, 0.1);
        --text: #f8fafc;
        --muted: #94a3b8;
        --subtle: #64748b;
        --pill-bg: rgba(255, 255, 255, 0.06);
        --shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: radial-gradient(circle at top, rgba(99, 102, 241, 0.12), transparent 55%), var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .card {
      width: 100%;
      max-width: 440px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 32px 28px;
      box-shadow: var(--shadow);
      text-align: center;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 5px 12px;
      border-radius: 999px;
      background: var(--pill-bg);
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.02em;
      color: var(--muted);
      margin-bottom: 22px;
    }
    .brand-dot {
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: linear-gradient(135deg, #6366f1, #22d3ee);
    }
    .icon-wrap {
      width: 52px;
      height: 52px;
      margin: 0 auto 18px;
      border-radius: 14px;
      display: grid;
      place-items: center;
      background: ${badgeBg};
      color: ${badgeColor};
    }
    h1 {
      margin: 0 0 10px;
      font-size: 21px;
      line-height: 1.3;
      font-weight: 650;
      letter-spacing: -0.01em;
    }
    p {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
      color: var(--muted);
    }
    .status {
      margin-top: 22px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      font-size: 12px;
      color: var(--subtle);
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="brand"><span class="brand-dot" aria-hidden="true"></span>PixCode</div>
    <div class="icon-wrap">${iconSvg}</div>
    <h1>${title}</h1>
    <p>${message}</p>
    <div class="status">${statusLabel} &middot; Safe to close this tab</div>
  </main>
</body>
</html>`;
}

function writeHtml(
  response: ServerResponse,
  status: number,
  input: { ok: boolean; title: string; message: string },
): void {
  response.writeHead(status, {
    Connection: "close",
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(renderOAuthCallbackHtml(input));
}

function closeServer(server: ReturnType<typeof createServer>): Promise<void> {
  if (!server.listening) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    // The browser callback response has ended; if the browser (such as Chrome/Safari) still maintains the HTTP keep-alive socket,
    // Simply calling server.close() will hang indefinitely, and idle must be actively reclaimed and residual connections forcibly disconnected after a short grace period.
    server.closeIdleConnections?.();
    const forceCloseTimer = setTimeout(() => {
      server.closeAllConnections?.();
    }, 100);
    forceCloseTimer.unref?.();
    server.close((error) => {
      clearTimeout(forceCloseTimer);
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function isAddressInfo(value: unknown): value is AddressInfo {
  return typeof value === "object" && value !== null && "port" in value;
}
