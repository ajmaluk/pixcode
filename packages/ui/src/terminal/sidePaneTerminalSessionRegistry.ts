// sidePaneTerminalSessionRegistry - A module-level singleton that keeps side pane terminal alive across workspace sessions.
//
// If xterm, PTY and subscription are held by TerminalSession component, uninstall triggered by switching workspace
// The process will be closed and the history will be lost. These resources are held by the module-level registry, and the component is only responsible for mounting and displaying.
// Terminal sessions can be kept alive across workspace switches.
//
// Repair ideas (symmetry of the lower side of the idea, but different forms):
//   Move the ownership of the side pane terminal's xterm instance + PTY association up to this module-level singleton,
//   Get out of the TerminalSession component effect life cycle. The component will not move when uninstalling or reinstalling xterm/PTY.
//   When re-hanging, press persistentKey(=tab.id) to retrieve the entry and physically move hostEl back to the container.
//
// Do not share the session with the lower terminal.
// Only SidePaneTerminalPane is accessed through the persistentKey prop of TerminalSession; no persistentKey is passed on the lower side.
// Taking the original effect path of TerminalSession has nothing to do with the registry.

import type { FitAddon } from "@xterm/addon-fit";
import type { ITheme, Terminal as XTerm } from "@xterm/xterm";
import type { ITerminalService } from "@pixcode/services";
import type { IDisposable } from "@pixcode/rpc";
import { uiMemoryDiagnosticsRegistry } from "@/lib/memoryDiagnostics.js";

/** Connection bindings of the same PTY are resident with the keepalive entries, and agent replacement does not re-create the terminal. */
export function createSidePaneTerminalConnection(options: {
  id: string;
  service: ITerminalService;
  onData: (data: string) => void;
  onExit: (exitCode: number) => void;
}) {
  let binding: { service: ITerminalService } | undefined;
  let subscriptions: IDisposable[] = [];
  let disposed = false;
  const clearSubscriptions = () => {
    for (const subscription of subscriptions.splice(0)) subscription.dispose();
  };
  const rebind = (service: ITerminalService) => {
    if (disposed || binding?.service === service) return;
    // The mobile bridge upgrade will release the old RPC. Revoke the intergenerational identity of the old callback first, and then unbind it to prevent late output from being serialized.
    binding = undefined;
    clearSubscriptions();
    const current = { service };
    binding = current;
    subscriptions = [
      service.onDynamicData(options.id)((data) => {
        if (binding === current) options.onData(data);
      }),
      service.onDynamicExit(options.id)((exitCode) => {
        if (binding === current) options.onExit(exitCode);
      }),
    ];
  };
  rebind(options.service);
  return {
    rebind,
    write(data: string): Promise<void> {
      return binding?.service.write({ id: options.id, data }) ?? Promise.resolve();
    },
    dispose(): Promise<void> {
      if (disposed) return Promise.resolve();
      disposed = true;
      const current = binding;
      binding = undefined;
      clearSubscriptions();
      return current?.service.dispose({ id: options.id }) ?? Promise.resolve();
    },
  };
}

/**
 * The resident resource for a side pane terminal session.
 *
 * - term/fitAddon: xterm instance (including scrollback history) + fit plug-in, reuse the same instance across workspaces.
 * - terminalId: PTY id assigned by terminalService (root-level shared service, local workspace shares baseServices).
 * - hostEl: the resident container of term.open. It physically moves between the stashDiv (hidden staging) and the actual render container,
 *           The xterm DOM subtree moves with it, and the term instance and scrollback remain unchanged.
 * - dispose: true recycling (tune when closing tab) - kill PTY + pin xterm + release subscription. Injected by the TerminalSession creator,
 *            The registry itself does not depend on terminalService (service uses dependency injection and is not hard-coded here).
 */
export interface SidePaneTerminalSessionEntry {
  key: string;
  term: XTerm;
  fitAddon: FitAddon;
  terminalId: string;
  /** The PTY holds the current connection after creation; entering, subscribing, and closing service proxies do not capture old React effects. */
  connection?: ReturnType<typeof createSidePaneTerminalConnection>;
  cwd: string;
  /**
   * The workspaceKey to which this terminal belongs (= workspaceIdentity?.trim() || workspacePath).
   * Only used for batch recycling by workspaceKey when the workspace tab is actually closed (symmetry of openWorkspaceKeys recycling on the lower side).
   * Cutting a workspace will not trigger recycling. It will be recycled only when the workspace is removed from openWorkspaceKeys.
   */
  workspaceKey: string;
  /** Reuse the existing client namespace to distinguish local directories with the same name on different devices connected to the mobile phone. */
  clientNamespace: string;
  terminalOwnerId?: string;
  hostEl: HTMLDivElement;
  /**
   * The terminal profile theme (the color of the user terminal configuration) returned by terminalService.create().
   * Bug background: The original implementation only writes the component's local terminalProfileThemeRef, and the ref is destroyed after the component is uninstalled;
   * When re-hanging, the ref of the new component is reset to undefined, and the reused observer uses undefined to merge the basic theme and discard the profile theme.
   * The ownership is moved up to the entry, so that the profile theme and term/PTY have the same permanent owner, and reuse across component life cycles is not lost.
   */
  profileTheme?: ITheme;
  /** True dispose: kill PTY + pin xterm + release subscription + remove hostEl. Injected by the creator (TerminalSession persistentKey path). */
  dispose: () => void;
}

// Module-level state: resident across workspaces and React component trees.
const sessions = new Map<string, SidePaneTerminalSessionEntry>();
// Memory diagnostic counter: There is no upper limit on the number of resident xterm instances, log first.
uiMemoryDiagnosticsRegistry.register("xterm", () => ({ sessions: sessions.size }));

// Hide the temporary container: store the detached hostEl to prevent the xterm DOM from being destroyed when React uninstalls the rendering container.
let stashDiv: HTMLDivElement | null = null;

function getStashDiv(): HTMLDivElement | null {
  // Compatibility: SSR/web test environment may not have document.
  if (typeof document === "undefined") return null;
  if (!stashDiv) {
    stashDiv = document.createElement("div");
    stashDiv.style.display = "none";
    stashDiv.setAttribute("data-side-pane-terminal-stash", "");
    document.body.appendChild(stashDiv);
  }
  return stashDiv;
}

function releaseEntry(key: string): void {
  const entry = sessions.get(key);
  if (!entry) return;
  sessions.delete(key);
  try {
    entry.dispose();
  } catch (error) {
    // Bug description: dispose internally kills PTY/pin xterm. In theory, it should not be thrown; but even if it is thrown, it cannot block the tab closing process.
    // Otherwise, a single terminal release exception will block the entire batch shutdown (close other/all). Swallowing logs, symmetrical underside fault tolerance.
    // Risk: PTY may remain and will be recovered by terminalService disposeAll when the host exits.
    if (typeof console !== "undefined") {
      // eslint-disable-next-line no-console
      console.warn("[sidePaneTerminalSessionRegistry] release dispose failed", error);
    }
  }
  entry.hostEl.remove();
}

/**
 * side pane terminal session module-level singleton.
 *
 * xterm and PTY are created and registered by TerminalSession; the entry holds the injected connection binding.
 * The registry is responsible for access, DOM movement and recycling, and does not create platform services or select the execution target of the workspace.
 */
export const sidePaneTerminalSessionRegistry = {
  has(key: string): boolean {
    return sessions.has(key);
  },

  get(
    key: string,
    scope?: { workspaceKey: string; clientNamespace: string },
  ): SidePaneTerminalSessionEntry | undefined {
    const entry = sessions.get(key);
    if (
      scope &&
      (entry?.workspaceKey !== scope.workspaceKey ||
        entry.clientNamespace !== scope.clientNamespace)
    ) {
      return undefined;
    }
    return entry;
  },

  /** After the resource is created for the first time in the TerminalSession persistentKey path, the entry is stored in the registry. */
  register(key: string, entry: SidePaneTerminalSessionEntry): void {
    sessions.set(key, entry);
  },

  /**
   * Physically move entry.hostEl to the host container (attach).
   * The .xterm DOM subtree of xterm moves with hostEl, and the term instance remains unchanged; the caller is responsible for fitAddon.fit() to restore the size after the move.
   */
  attachDom(key: string, host: HTMLElement): void {
    const entry = sessions.get(key);
    if (!entry) return;
    if (entry.hostEl.parentElement === host) return;
    host.appendChild(entry.hostEl);
  },

  /**
   * Move entry.hostEl back to stashDiv(detach).
   * Called when the component is uninstalled - no dispose term/PTY/subscription, the resources are left in the registry for reuse next time.
   */
  detachDom(key: string): void {
    const entry = sessions.get(key);
    if (!entry) return;
    const stash = getStashDiv();
    if (!stash) return;
    if (entry.hostEl.parentElement === stash) return;
    stash.appendChild(entry.hostEl);
  },

  /** When explicitly closing the side pane terminal tab: true dispose (kill PTY + pin xterm + release subscription). */
  release(key: string): void {
    releaseEntry(key);
  },

  /**
   * Batch recycling (filtered by workspaceKey when the workspace tab is closed).
   * The openWorkspaceKeys recycling logic of Terminal.tsx on the lower side of the symmetry.
   */
  releaseByPredicate(pred: (entry: SidePaneTerminalSessionEntry) => boolean): void {
    for (const [key, entry] of sessions) {
      if (pred(entry)) {
        releaseEntry(key);
      }
    }
  },

  /** Clean up the old xterm/id when the Host owner has ended; the owner of the bridge replacement on the same page remains unchanged and continues to be kept alive. */
  releaseStaleOwner(clientNamespace: string, terminalOwnerId: string | undefined): void {
    for (const [key, entry] of sessions) {
      if (entry.clientNamespace === clientNamespace && entry.terminalOwnerId !== terminalOwnerId) {
        releaseEntry(key);
      }
    }
  },

  /** Test only: Clear all sessions and remove stashDiv. */
  clearForTest(): void {
    for (const key of Array.from(sessions.keys())) {
      releaseEntry(key);
    }
    sessions.clear();
    if (stashDiv && typeof document !== "undefined") {
      stashDiv.remove();
      stashDiv = null;
    }
  },
};
