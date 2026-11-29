import type { IDisposable } from "@pixcode/rpc";
import type { ExtensionError } from "@pixcode/shared/extension-host";

// The call type shared by the capability gateway and each backend (docs/plugins/extension-host.md §7.2, §17.3). into a separate file,
// The backend does not have to rely on the gateway itself (otherwise the gateway → backend → gateway loops).

export interface CapabilityCallContext {
  /** Caller plug-in id. Per-plugin authorization and auditing are for attribution, not security boundaries (§7.3). */
  pluginId: string;
  /** The extended process generation reached by the call (the gen of this connection). */
  gen: number;
}

/**
 * The return of the subscription handler function: one more fail than Event, which the backend uses to end the subscription with an error (upper limit, target unavailable, etc., §17.3).
 * Ordinary Events with only listeners also satisfy this type.
 */
export type CapabilitySubscription<T> = (
  listener: (event: T) => void,
  fail: (error: ExtensionError) => void,
) => IDisposable;
