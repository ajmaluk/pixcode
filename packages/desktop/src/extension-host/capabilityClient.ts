import {
  ExtensionError,
  capabilitySubscriptionMessageSchema,
  getCapabilityDef,
  isExtensionError,
  type CapabilitySubscriptionErrorListener,
  type IExtensionWindowChannel,
} from "@pixcode/shared/extension-host";
import { hostLog, runAsPlugin } from "#src/extension-host/runtime.js";

// Generic wrapper for capabilities section (docs/plugins/extension-host.md §7.2):
// call is packaged into (input) => Promise<output>; subscribe is packaged into (listener, onError?) => Disposable.
// The first listener subscribes to the Window Host when it is registered, and unsubscribes when the last listener is recycled; the Window Host automatically resubscribes after reconnecting.
// The subscribed event is an envelope (§17.3 "Subscription Error"): error ends this subscription, notifies each listening onError, and does not resubscribe afterwards.

interface Subscription {
  key: string;
  pluginId: string;
  capabilityId: string;
  input: unknown;
  /** Listen → for its onError (undefined if not given). */
  listeners: Map<(event: unknown) => void, CapabilitySubscriptionErrorListener | undefined>;
  remote: { dispose(): void } | null;
}

export class CapabilityClient {
  private channel: IExtensionWindowChannel | null = null;
  private readonly subscriptions = new Map<string, Subscription>();

  /** Newly connected to a Window Host: Ability to resubscribe to a host that is still listening. */
  attach(channel: IExtensionWindowChannel): void {
    this.detach();
    this.channel = channel;
    for (const subscription of this.subscriptions.values()) this.openRemote(subscription);
  }

  /** Window Host is disconnected: the capability call returns host-unavailable, the subscription is suspended, and the monitoring is retained. */
  detach(): void {
    this.channel = null;
    for (const subscription of this.subscriptions.values()) {
      subscription.remote?.dispose();
      subscription.remote = null;
    }
  }

  async call(pluginId: string, capabilityId: string, input: unknown): Promise<unknown> {
    const def = getCapabilityDef(capabilityId);
    if (!def || def.kind !== "call") {
      throw new ExtensionError("not-declared", `unknown capability: ${capabilityId}`);
    }
    const parsed = def.input.safeParse(input);
    if (!parsed.success) {
      throw new ExtensionError("invalid-input", `${capabilityId}: ${parsed.error.message}`);
    }
    const channel = this.channel;
    if (!channel) throw new ExtensionError("host-unavailable", "no Window Host is connected");
    try {
      return await channel.call({ pluginId, capabilityId, input: parsed.data });
    } catch (error) {
      if (isExtensionError(error)) throw new ExtensionError(error.code, error.message);
      throw new ExtensionError("internal", `${capabilityId} failed`);
    }
  }

  subscribe(
    pluginId: string,
    capabilityId: string,
    input: unknown,
    listener: (event: unknown) => void,
    onError?: CapabilitySubscriptionErrorListener,
  ): { dispose(): void } {
    const def = getCapabilityDef(capabilityId);
    if (!def || def.kind !== "subscribe") {
      throw new ExtensionError("not-declared", `unknown capability: ${capabilityId}`);
    }
    const parsed = def.input.safeParse(input);
    if (!parsed.success) {
      throw new ExtensionError("invalid-input", `${capabilityId}: ${parsed.error.message}`);
    }
    const key = JSON.stringify([pluginId, capabilityId, parsed.data ?? null]);
    let subscription = this.subscriptions.get(key);
    if (!subscription) {
      subscription = {
        key,
        pluginId,
        capabilityId,
        input: parsed.data,
        listeners: new Map(),
        remote: null,
      };
      this.subscriptions.set(key, subscription);
    }
    subscription.listeners.set(listener, onError);
    if (!subscription.remote) this.openRemote(subscription);
    const current = subscription;
    return {
      dispose: () => {
        current.listeners.delete(listener);
        if (current.listeners.size > 0) return;
        current.remote?.dispose();
        current.remote = null;
        // The subscription that has ended due to an error is not in the table (or there is already a new subscription with the same key in the table): only delete itself.
        if (this.subscriptions.get(key) === current) this.subscriptions.delete(key);
      },
    };
  }

  private openRemote(subscription: Subscription): void {
    if (!this.channel || subscription.remote) return;
    const event = this.channel.onDynamicSubscribe({
      pluginId: subscription.pluginId,
      capabilityId: subscription.capabilityId,
      input: subscription.input,
    });
    let ended = false;
    const remote = event((raw) => {
      if (ended) return;
      const message = capabilitySubscriptionMessageSchema.safeParse(raw);
      if (!message.success) {
        hostLog(
          "warn",
          `dropped an invalid ${subscription.capabilityId} event`,
          subscription.pluginId,
        );
        return;
      }
      if (message.data.kind === "error") {
        ended = true;
        this.fail(subscription, new ExtensionError(message.data.code, message.data.message));
        return;
      }
      const payload = message.data.event;
      for (const listener of subscription.listeners.keys()) {
        try {
          runAsPlugin(subscription.pluginId, () => listener(payload));
        } catch (error) {
          hostLog(
            "error",
            `listener of ${subscription.capabilityId} threw: ${error instanceof Error ? error.message : String(error)}`,
            subscription.pluginId,
          );
        }
      }
    });
    // The error may arrive synchronously before event() returns (admission is denied): at this time, fail has cleared the remote, and it is released here.
    if (ended) remote.dispose();
    else subscription.remote = remote;
  }

  /**
   * The subscription ended with an error: deleted from the table (not resubscribed after reconnection), notifying each listener of onError.
   * If the plug-in is not given onError, a warn will be recorded, and the error will not disappear silently.
   */
  private fail(subscription: Subscription, error: ExtensionError): void {
    subscription.remote?.dispose();
    subscription.remote = null;
    if (this.subscriptions.get(subscription.key) === subscription) {
      this.subscriptions.delete(subscription.key);
    }
    const listeners = [...subscription.listeners.values()];
    subscription.listeners.clear();
    if (listeners.every((onError) => !onError)) {
      hostLog(
        "warn",
        `subscription ${subscription.capabilityId} ended: ${error.code} ${error.message}`,
        subscription.pluginId,
      );
      return;
    }
    for (const onError of listeners) {
      if (!onError) continue;
      try {
        runAsPlugin(subscription.pluginId, () => onError(error));
      } catch (thrown) {
        hostLog(
          "error",
          `onError of ${subscription.capabilityId} threw: ${thrown instanceof Error ? thrown.message : String(thrown)}`,
          subscription.pluginId,
        );
      }
    }
  }
}
