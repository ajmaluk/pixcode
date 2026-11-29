import { App, LATEST_PROTOCOL_VERSION, PostMessageTransport } from "@modelcontextprotocol/ext-apps";
import { PIXCODE_GLOBALS_EVENT, createPluginSandboxAliasRuntime } from "./aliasRuntime.js";
import { OPENAI_SET_GLOBALS_EVENT } from "./openaiAlias.js";

/**
 * `window.pixcode` / `window.openai` alias injected into the top of the plugin HTML (packaged as IIFE as out/plugin-sandbox/plugin-sandbox-alias.js).
 * Thin packaging on the official `App`: only communicates with the parent window (trusted relay shell, origin is shell-<id>); lazy connection,
 * The page of the self-built official `App` will not be ui/initialized one more time because of the alias.
 */
// Not here `declare global` extends Window: the alias script shares tsconfig with the host renderer, `pixcode?: unknown` will override the host pair
// Type of `window.pixcode` (preload bridge). Only defineProperty / `in` checks are used here, no type declaration is required.

const app = new App(
  { name: "pixcode-alias", version: "1" },
  {},
  // The page using the alias adjusts notifyIntrinsicHeight by itself; the automatic ResizeObserver will report repeatedly with the app built by the page.
  { autoResize: false },
);

const runtime = createPluginSandboxAliasRuntime({
  app,
  // Only messages from the relay shell (window.parent) are accepted; the transport of the SDK is sent with "*", and the origin is verified by the shell side.
  transport: new PostMessageTransport(window.parent, window.parent),
  protocolVersion: LATEST_PROTOCOL_VERSION,
  onChange: (globals) => {
    window.dispatchEvent(new CustomEvent(PIXCODE_GLOBALS_EVENT));
    window.dispatchEvent(new CustomEvent(OPENAI_SET_GLOBALS_EVENT, { detail: { globals } }));
  },
});

// The alias receives the JSON-RPC (response/notification) from the host before handshaking = the official app built by the page is already communicating, and the alias no longer shakes hands (see markForeignApp).
window.addEventListener("message", (event) => {
  if (runtime.connecting || event.source !== window.parent) return;
  const data = event.data as { jsonrpc?: unknown } | null;
  if (data && typeof data === "object" && data.jsonrpc === "2.0") runtime.markForeignApp();
});

Object.defineProperty(window, "pixcode", {
  value: runtime.pixcode,
  writable: false,
  configurable: false,
  enumerable: true,
});
// If the page comes with window.openai (such as the polyfill that comes with the page), it will not be covered.
if (!("openai" in window)) {
  Object.defineProperty(window, "openai", {
    value: runtime.openai,
    writable: false,
    configurable: false,
    enumerable: true,
  });
}
