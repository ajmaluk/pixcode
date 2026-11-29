import type {
  McpAppCspRelaxations,
  McpAppsResourcePermission,
  McpToolUiCsp,
} from "@pixcode/shared/mcp-apps";
import { normalizeCspOrigin } from "@pixcode/shared/mcp-apps";
import { buildPluginSandboxShellUrl } from "./contract.js";

/**
 * App iframe of CSP: The default is strictly MCP Apps canonical block (`default-src 'none'; script-src 'self' 'unsafe-inline'; …`),
 * The four types of domains only release the origin declared by the resource `_meta.ui.csp` (the specification MUST NOT release undeclared domains).
 * Inline script / style must be allowed - HTML resources of MCP Apps are generally inline scripts, and the isolation boundary is independent partition + independent origin +
 * iframe sandbox instead of disabling inlining.
 *
 * The only difference from the specification default is the non-domain class source: `script-src` plus `blob: data:` (the single-file packager converts the chunk of worker/dynamic import
 * Inline into a data: URL, as is the case with the pdf.js worker in the official pdf-server example; this does not add any capabilities when 'unsafe-inline' is already available.
 * The official reference host basic-host is also allowed), `blob:` (canvas export/worker), `font-src 'self' data:` (not available by default in the specification)
 * font-src, press default-src 'none' to block even embedded fonts). `'unsafe-eval'` / `'wasm-unsafe-eval'` No default release: required
 * eval / WebAssembly resources (such as OpenPencil's kiwi schema compilation and CanvasKit) are declared in the resource `_meta["pixcode/csp"]`.
 */
export function buildPluginSandboxCsp(input: {
  csp?: McpToolUiCsp;
  cspRelaxations?: McpAppCspRelaxations;
  sandboxId: string;
  appIdentity: string;
}): string {
  const resource = normalizeOrigins(input.csp?.resourceDomains);
  const connect = normalizeOrigins(input.csp?.connectDomains);
  const frame = normalizeOrigins(input.csp?.frameDomains);
  const baseUri = normalizeOrigins(input.csp?.baseUriDomains);
  if (!PLUGIN_SANDBOX_CSP_HOST_SAFE_ID.test(input.sandboxId)) {
    // See registry createId Note: Illegal characters will silently change frame-ancestors to 'none', which is directly rejected instead of generating bad headers.
    throw new Error(`plugin sandbox id is not CSP host-safe: ${input.sandboxId}`);
  }
  const shellUrl = new URL(buildPluginSandboxShellUrl(input.sandboxId, input.appIdentity));
  const shellOrigin = `${shellUrl.protocol}//${shellUrl.host}`;
  const scriptSources = [
    "'self'",
    "'unsafe-inline'",
    "blob:",
    "data:",
    ...(input.cspRelaxations?.unsafeEval ? ["'unsafe-eval'"] : []),
    ...(input.cspRelaxations?.wasmUnsafeEval ? ["'wasm-unsafe-eval'"] : []),
    ...resource,
  ];
  return [
    "default-src 'none'",
    `script-src ${scriptSources.join(" ")}`,
    `style-src ${["'self'", "'unsafe-inline'", ...resource].join(" ")}`,
    `img-src ${["'self'", "data:", "blob:", ...resource].join(" ")}`,
    `media-src ${["'self'", "data:", "blob:", ...resource].join(" ")}`,
    `font-src ${["'self'", "data:", ...resource].join(" ")}`,
    `connect-src ${connect.length > 0 ? connect.join(" ") : "'none'"}`,
    `frame-src ${frame.length > 0 ? frame.join(" ") : "'none'"}`,
    `base-uri ${["'self'", ...baseUri].join(" ")}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    `frame-ancestors ${shellOrigin}`,
    "form-action 'none'",
  ].join("; ");
}

/** Host character set for CSP host-source (ALPHA/DIGIT/"-"). */
export const PLUGIN_SANDBOX_CSP_HOST_SAFE_ID = /^[A-Za-z0-9-]+$/;

/** The trusted shell only loads packaged resources and does not connect to the Internet. */
export const PLUGIN_SANDBOX_SHELL_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "frame-src pixcode-sandbox:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'self'",
].join("; ");

export const PLUGIN_SANDBOX_PERMISSIONS_POLICY = [
  "camera=()",
  "microphone=()",
  "geolocation=()",
  "display-capture=()",
  "payment=()",
  "usb=()",
  "clipboard-read=()",
].join(", ");

/**
 * Relax Permissions-Policy by resource declaration: the shell document uses `*` for the declared characteristics (it only embeds the sandbox plug-in iframe,
 * The origin string of a custom scheme may not be accepted by Chromium), and the plug-in document uses `(self)`; if it is not declared, it will be `()`.
 */
export function buildPluginSandboxPermissionsPolicy(
  permissions: readonly McpAppsResourcePermission[] | undefined,
  document: "shell" | "plugin",
): string {
  const granted = new Set(permissions ?? []);
  const allow = document === "shell" ? "*" : "(self)";
  return [
    `camera=${granted.has("camera") ? allow : "()"}`,
    `microphone=${granted.has("microphone") ? allow : "()"}`,
    `geolocation=${granted.has("geolocation") ? allow : "()"}`,
    "display-capture=()",
    "payment=()",
    "usb=()",
    "clipboard-read=()",
  ].join(", ");
}

function normalizeOrigins(list: string[] | undefined): string[] {
  if (!list) return [];
  const origins = list
    .map(normalizeCspOrigin)
    .filter((origin): origin is string => origin !== null);
  return [...new Set(origins)];
}
