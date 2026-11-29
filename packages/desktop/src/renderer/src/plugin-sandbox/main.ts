import { createPluginSandboxRelay, resolvePluginSandboxShellIdentity } from "./relay.js";

/**
 * DOM wiring of trusted relay shell: monitor the init frame transferred by preload, create plug-in iframe,
 * Only messages from this iframe with origin of plugin-<id> are accepted and forwarded to the host port unchanged; the reverse is also true.
 */
const root = document.getElementById("root") ?? document.body;
const errorNode = document.getElementById("error");
const identity = resolvePluginSandboxShellIdentity(window.location.href);
let frameElement: HTMLIFrameElement | null = null;

function showError(message: string): void {
  if (errorNode) {
    errorNode.textContent = message;
    errorNode.hidden = false;
  }
}

if (!identity) {
  showError(`Plugin sandbox: unexpected shell origin ${window.location.origin}`);
} else {
  const relay = createPluginSandboxRelay({
    ...identity,
    createPluginFrame(src, allow) {
      const iframe = document.createElement("iframe");
      // Specification MUST: allow-scripts + allow-same-origin; form interaction is allowed allow-forms.
      iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms");
      // The permissions declared by the resource (camera/microphone/geolocation/clipboard-write) are delegated to the cross-origin plug-in iframe;
      // To be truly released, you have to go through main's permission gate (no rejection statement, first use pop-up box).
      if (allow) iframe.setAttribute("allow", allow);
      iframe.setAttribute("referrerpolicy", "no-referrer");
      iframe.title = "plugin";
      iframe.src = src;
      iframe.addEventListener("error", () =>
        console.warn(`[plugin-sandbox-shell] frame error src=${src}`),
      );
      root.appendChild(iframe);
      frameElement = iframe;
      return {
        postMessage(message, targetOrigin) {
          iframe.contentWindow?.postMessage(message, targetOrigin);
        },
        remove() {
          iframe.remove();
          if (frameElement === iframe) frameElement = null;
        },
      };
    },
    showError,
    log: (message) => console.warn(message),
  });

  window.addEventListener("message", (event) => {
    // preload postMessage on the same window; the message source of the plug-in iframe is its contentWindow.
    if (event.source === window && event.origin === window.location.origin) {
      relay.handleInit(
        event.data,
        event.ports as unknown as Parameters<typeof relay.handleInit>[1],
      );
      return;
    }
    if (
      frameElement &&
      event.source === frameElement.contentWindow &&
      event.origin === identity.pluginOrigin
    ) {
      relay.handleFrameMessage(event.data);
      return;
    }
    // Messages that do not match the source or origin will be discarded; the guest console will go to the main log to facilitate troubleshooting sandbox origin issues.
    console.warn(
      `[plugin-sandbox-shell] dropped message origin=${event.origin} expected=${identity.pluginOrigin} fromFrame=${String(
        Boolean(frameElement && event.source === frameElement.contentWindow),
      )}`,
    );
  });

  window.addEventListener("beforeunload", () => relay.dispose());
}
