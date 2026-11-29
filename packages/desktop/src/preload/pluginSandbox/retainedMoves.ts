/** Execute in the main world before registering the webview in Electron; the function cannot capture the closure of preload. */
export function enableSandboxRetainedMoves(): boolean {
  if (typeof Element.prototype.moveBefore !== "function") return false;
  const define = customElements.define;
  customElements.define = function (name, constructor, options) {
    if (name === "webview") {
      const prototype = constructor.prototype as HTMLElement & {
        connectedCallback(): void;
        disconnectedCallback(): void;
        connectedMoveCallback?: () => void;
      };
      // Electron 41 does not register the move callback, moveBefore will still disconnect/reconnect and clear the guest.
      // Mark-only sandboxes skip this pair of callbacks; true remove with a normal webview retains the original behavior.
      if (!prototype.connectedMoveCallback) {
        const connect = prototype.connectedCallback,
          disconnect = prototype.disconnectedCallback;
        prototype.connectedMoveCallback = function () {
          if (this.hasAttribute("data-pixcode-retained-sandbox")) return;
          disconnect.call(this);
          connect.call(this);
        };
      }
      customElements.define = define;
    }
    return define.call(this, name, constructor, options);
  };
  return true;
}
