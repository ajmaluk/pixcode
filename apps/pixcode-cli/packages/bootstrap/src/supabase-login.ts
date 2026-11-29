import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import {
  createSharedPixCodeCredentialStore,
  openUrlInBrowser,
  renderOAuthCallbackHtml,
  SHARED_PIXCODE_CREDENTIAL_KEYS,
  type BrowserOpenResult,
  type SharedPixCodeCredentialStore,
} from "@pixcode/adapters";
import type { EnvRecord } from "@pixcode/adapters/model";
import { PixCodeCliLoginError } from "./auth-login-contract.js";
import { waitWithAbort } from "./auth-login-abort.js";

const DEFAULT_SUPABASE_URL = "https://aatqoxfmwnvkgkzjnchx.supabase.co";
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable__372Z7W5fFUF2OSBUEHw7Q_7xL1r94S";
const DEFAULT_ACCOUNT_URL = "https://pixcode.uthakkan.in/account";
const LOOPBACK_PORTS = [5173, 4173] as const;
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

export interface PixCodeSupabaseLoginOptions {
  abortSignal?: AbortSignal;
  credentialStore?: SharedPixCodeCredentialStore;
  env?: EnvRecord;
  fetchImpl?: typeof fetch;
  noBrowser?: boolean;
  onAuthorizeUrl?: (data: { authorize_url: string }) => void | Promise<void>;
  onBrowserOpen?: (result: BrowserOpenResult) => void | Promise<void>;
  openBrowser?: (url: string) => Promise<BrowserOpenResult>;
  timeoutMs?: number;
}

export interface PixCodeSupabaseLoginResult {
  browser?: BrowserOpenResult;
  credentialsPath: string;
  providerId: "supabase";
  user: { avatar?: string; email?: string; name?: string; user_id: string };
}

interface CallbackSession {
  accessToken: string;
  refreshToken?: string;
}

function readEnv(env: EnvRecord, key: string): string | undefined {
  const value = env[key]?.trim();
  return value ? value : undefined;
}

function supabaseConfig(env: EnvRecord) {
  const supabaseUrl = (
    readEnv(env, "PIXCODE_SUPABASE_URL") ??
    readEnv(env, "SUPABASE_URL") ??
    readEnv(env, "VITE_SUPABASE_URL") ??
    DEFAULT_SUPABASE_URL
  ).replace(/\/+$/u, "");
  return {
    accountUrl: readEnv(env, "PIXCODE_ACCOUNT_URL") ?? DEFAULT_ACCOUNT_URL,
    publishableKey:
      readEnv(env, "PIXCODE_SUPABASE_PUBLISHABLE_KEY") ??
      readEnv(env, "SUPABASE_ANON_KEY") ??
      readEnv(env, "VITE_SUPABASE_ANON_KEY") ??
      DEFAULT_SUPABASE_PUBLISHABLE_KEY,
    supabaseUrl,
  };
}

async function listen(server: Server, port: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
}

async function startCallbackServer(state: string): Promise<{
  close: () => Promise<void>;
  redirectUri: string;
  session: Promise<CallbackSession>;
}> {
  let resolveSession: (session: CallbackSession) => void = () => undefined;
  let rejectSession: (error: Error) => void = () => undefined;
  const session = new Promise<CallbackSession>((resolve, reject) => {
    resolveSession = resolve;
    rejectSession = reject;
  });
  const createCallbackServer = () => createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname !== "/auth/callback") {
      response.writeHead(404, {
        Connection: "close",
        "Content-Type": "text/html; charset=utf-8",
      });
      response.end(
        renderOAuthCallbackHtml({
          ok: false,
          title: "Sign-in Link Expired",
          message: "This sign-in callback URL is invalid or has expired. You can close this window and return to PixCode.",
        }),
      );
      return;
    }
    const accessToken = url.searchParams.get("access_token")?.trim();
    const callbackState = url.searchParams.get("state")?.trim();
    if (!accessToken || callbackState !== state) {
      response.writeHead(400, {
        Connection: "close",
        "Content-Type": "text/html; charset=utf-8",
      });
      response.end(
        renderOAuthCallbackHtml({
          ok: false,
          title: "PixCode Sign-in Failed",
          message: "Sign-in could not be verified. You can close this window and return to PixCode to try again.",
        }),
      );
      rejectSession(new PixCodeCliLoginError("auth_failed", "PixCode sign-in callback was invalid."));
      return;
    }
    response.writeHead(200, {
      Connection: "close",
      "Content-Type": "text/html; charset=utf-8",
    });
    response.end(
      renderOAuthCallbackHtml({
        ok: true,
        title: "Signed in to PixCode",
        message: "You're connected. You can close this window and return to PixCode.",
      }),
    );
    resolveSession({
      accessToken,
      ...(url.searchParams.get("refresh_token")?.trim()
        ? { refreshToken: url.searchParams.get("refresh_token")!.trim() }
        : {}),
    });
  });
  let lastError: unknown;
  for (const port of LOOPBACK_PORTS) {
    const server = createCallbackServer();
    try {
      await listen(server, port);
      return {
        close: () => new Promise<void>((resolve) => server.close(() => resolve())),
        redirectUri: `http://localhost:${port}/auth/callback`,
        session,
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw new PixCodeCliLoginError(
    "auth_failed",
    "PixCode login needs localhost port 5173 or 4173 to be free.",
    { cause: lastError },
  );
}

async function fetchSupabaseUser(
  fetchImpl: typeof fetch,
  supabaseUrl: string,
  publishableKey: string,
  accessToken: string,
): Promise<PixCodeSupabaseLoginResult["user"]> {
  const response = await fetchImpl(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: publishableKey, Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new PixCodeCliLoginError("auth_failed", "PixCode sign-in could not be verified.");
  }
  const user = (await response.json()) as {
    email?: string;
    id?: string;
    user_metadata?: { avatar_url?: string; full_name?: string; name?: string; picture?: string };
  };
  if (!user.id) throw new PixCodeCliLoginError("auth_failed", "PixCode user response was invalid.");
  const name = user.user_metadata?.full_name ?? user.user_metadata?.name ?? user.email;
  const avatar = user.user_metadata?.avatar_url ?? user.user_metadata?.picture;
  return {
    user_id: user.id,
    ...(user.email ? { email: user.email } : {}),
    ...(name ? { name } : {}),
    ...(avatar ? { avatar } : {}),
  };
}

export async function loginPixCodeSupabaseCli(
  options: PixCodeSupabaseLoginOptions = {},
): Promise<PixCodeSupabaseLoginResult> {
  const env = options.env ?? process.env;
  const config = supabaseConfig(env);
  const credentialStore = options.credentialStore ?? createSharedPixCodeCredentialStore({ env });
  const credentialGuard = await credentialStore.captureRecoveryGuard();
  const expectedSession = await credentialStore.loadOAuthSessionSnapshot();
  await credentialStore.assertWritable();
  const state = randomBytes(32).toString("hex");
  const callback = await startCallbackServer(state);
  try {
    const authorizeUrl = new URL(config.accountUrl);
    authorizeUrl.searchParams.set("state", state);
    authorizeUrl.searchParams.set("redirect_to", callback.redirectUri);
    await options.onAuthorizeUrl?.({ authorize_url: authorizeUrl.toString() });
    const browser = options.noBrowser
      ? undefined
      : await (options.openBrowser ?? openUrlInBrowser)(authorizeUrl.toString());
    if (browser) await options.onBrowserOpen?.(browser);
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const session = await Promise.race([
      waitWithAbort(callback.session, options.abortSignal),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(
          () => reject(new PixCodeCliLoginError("auth_timeout", "Authorization timed out. Please retry login.")),
          timeoutMs,
        );
      }),
    ]).finally(() => {
      if (timeout) clearTimeout(timeout);
    });
    const user = await fetchSupabaseUser(
      options.fetchImpl ?? fetch,
      config.supabaseUrl,
      config.publishableKey,
      session.accessToken,
    );
    const displayName = user.name || user.email || user.user_id;
    try {
      await credentialGuard.run(async () => {
        const committed = await credentialStore.updateMany(
          {
            ...Object.fromEntries(
              Object.values(SHARED_PIXCODE_CREDENTIAL_KEYS).map((key) => [key, null]),
            ),
            [SHARED_PIXCODE_CREDENTIAL_KEYS.activeProvider]: "supabase",
            "oauth:supabase:access_token": session.accessToken,
            "oauth:supabase:refresh_token": session.refreshToken ?? null,
            "oauth:supabase:user_info": JSON.stringify({
              id: user.user_id,
              username: user.email || displayName,
              displayName,
              ...(user.avatar ? { avatarUrl: user.avatar } : {}),
              rawProfile: user,
            }),
          },
          { expected: expectedSession },
        );
        if (!committed) throw new Error("OAuth session changed before login commit");
      });
    } catch (error) {
      throw new PixCodeCliLoginError(
        "credential_write_failed",
        "Login succeeded but writing credentials failed.",
        { cause: error },
      );
    }
    return {
      ...(browser ? { browser } : {}),
      credentialsPath: credentialStore.filePath,
      providerId: "supabase",
      user,
    };
  } finally {
    await callback.close();
  }
}
