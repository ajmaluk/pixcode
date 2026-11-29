import type {
  ListResourceTemplatesResult,
  ListResourcesResult,
  ReadResourceResult,
} from "@modelcontextprotocol/client";
import { INVALID_PARAMS, ProtocolError } from "@modelcontextprotocol/client";
import type { IPluginUiBridgeService, PluginUiPluginScope } from "@pixcode/services";
import type { PluginUiHostBridge } from "./pluginUiHostBridge.js";

/**
 * An MCP resource request (read / list / templates / subscribe / unsubscribe) initiated by a sandbox instance is received by the official AppBridge:
 * Same as plug-in server, ownership is verified by agent. Subscription registration presses uri → Agent intergenerational accounting: repeated subscriptions (including in-transit) of the same instance are merged;
 * Late success (the instance has been destroyed or the guest has been replaced) will be unsubscribed immediately; `unsubscribeAll` will be unsubscribed uri by uri when the guest is replaced or disposed.
 * (Best effort, the agent session is closed).
 */
export interface PluginUiResourceSubscriptionsDeps {
  bridge: Pick<
    IPluginUiBridgeService,
    | "readResource"
    | "listResources"
    | "listResourceTemplates"
    | "subscribeResource"
    | "unsubscribeResource"
  >;
  pluginScope(): PluginUiPluginScope;
  scopeId: string;
  /** The current Agent generation; undefined when the instance is not ready. */
  currentGeneration(): number | undefined;
  isDisposed(): boolean;
}

export interface PluginUiResourceSubscriptions {
  /** Hang resources/read, list, templates/list, subscribe, and unsubscribe processors for the current AppBridge. */
  install(bridge: PluginUiHostBridge): void;
  /** Whether this instance is subscribed to the uri (notifications are only delivered to subscribed ones). */
  has(uri: string): boolean;
  unsubscribeAll(): void;
}

export function createPluginUiResourceSubscriptions(
  deps: PluginUiResourceSubscriptionsDeps,
): PluginUiResourceSubscriptions {
  const subscribed = new Map<string, number>();
  const inflight = new Map<string, Promise<void>>();
  const params = (uri: string, generation: number) => ({
    ...deps.pluginScope(),
    scopeId: deps.pluginScope().instance.token,
    generation,
    uri,
  });
  const unsubscribeQuietly = (uri: string, generation: number) => {
    void deps.bridge.unsubscribeResource(params(uri, generation)).catch(() => undefined);
  };

  const assertCurrent = () => {
    if (deps.isDisposed()) throw new Error("MCP App instance was closed");
  };
  const subscribe = (uri: string): Promise<void> => {
    assertCurrent();
    const generation = deps.currentGeneration();
    if (generation === undefined) {
      throw new ProtocolError(INVALID_PARAMS, "sandbox is not attached");
    }
    if (subscribed.get(uri) === generation) return Promise.resolve();
    let run = inflight.get(uri);
    if (!run) {
      const bound = params(uri, generation);
      run = deps.bridge
        .subscribeResource(bound)
        .then(() => {
          if (deps.isDisposed() || deps.currentGeneration() !== generation) {
            void deps.bridge.unsubscribeResource(bound).catch(() => undefined);
            return;
          }
          subscribed.set(uri, generation);
        })
        .finally(() => {
          if (inflight.get(uri) === run) inflight.delete(uri);
        });
      inflight.set(uri, run);
    }
    return run;
  };

  return {
    install(bridge) {
      bridge.onreadresource = async (request) => {
        assertCurrent();
        return (await deps.bridge.readResource({
          ...deps.pluginScope(),
          uri: request.uri,
        })) as unknown as ReadResourceResult;
      };
      bridge.onlistresources = async (request) => {
        assertCurrent();
        return (await deps.bridge.listResources({
          ...deps.pluginScope(),
          ...(request?.cursor ? { cursor: request.cursor } : {}),
        })) as unknown as ListResourcesResult;
      };
      bridge.onlistresourcetemplates = async (request) => {
        assertCurrent();
        return (await deps.bridge.listResourceTemplates({
          ...deps.pluginScope(),
          ...(request?.cursor ? { cursor: request.cursor } : {}),
        })) as unknown as ListResourceTemplatesResult;
      };
      // resources/subscribe is a PixCode extension (declared experimental["pixcode/resourceSubscribe"]), and the standard method takes the form of two parameters.
      bridge.setRequestHandler("resources/subscribe", async (request) => {
        await subscribe(request.params.uri);
        return {};
      });
      bridge.setRequestHandler("resources/unsubscribe", async (request) => {
        const uri = request.params.uri;
        const generation = subscribed.get(uri);
        if (generation === undefined) return {};
        subscribed.delete(uri);
        await deps.bridge.unsubscribeResource(params(uri, generation));
        return {};
      });
    },
    has: (uri) => subscribed.has(uri),
    unsubscribeAll() {
      for (const [uri, generation] of subscribed) unsubscribeQuietly(uri, generation);
      subscribed.clear();
    },
  };
}
