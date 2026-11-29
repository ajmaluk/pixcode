import type { Event, IDisposable } from "@pixcode/rpc";
import type { PixCodePluginUserConfigOption } from "@pixcode/shared";
import {
  ExtensionError,
  type ExtensionSettings,
  type ExtensionSettingsUpdate,
} from "@pixcode/shared/extension-host";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";
import type { IPluginManagementService } from "#src/plugins/pluginManagement.js";
import type { PluginUserOptionsReader } from "#src/pixcode-agent/pluginHostQueriesClient.js";

// Plug-in settings backend (docs/plugins/extension-host.md §16.7, §18.1 H1, ① Adjust existing services):
// Capabilities settings.get/settings.onDidChange/settings.update.
// - The owner of the value is CLI: read plugins/readUserOptions (valid values ​​at the user level, including sensitive values). The reader is only within the Window Host process,
//   Not on any RPC channel; here only the value of the caller's own plugin is handed over (the gateway injects the plugin id).
// - The old CLI does not have plugins/readUserOptions: take non-sensitive values ​​from plugins/list (user view), and only warn once for the entire Window Host.
// - The change signal comes from the successful return of the plug-in management service (configure/reset_config, user scope), no listening files.
// - settings.update: According to the userConfig verification key and value type of this plug-in, then write the user layer through the same plug-in management service
//   (Save the same path as the settings page); the success signal triggers onDidChange as usual.
// There are no values ​​in the log, only the plugin id and key number.

export interface SettingsBackendDeps {
  /** Reader in the Window Host process (getPluginUserOptionsReader); if not available, it will be handled according to the old CLI. */
  reader: PluginUserOptionsReader | undefined;
  pluginManagement: Pick<IPluginManagementService, "listPlugins" | "configurePlugin">;
  /** The local directory used to read the user-level plug-in list (the same one as the static table). */
  inventoryWorkspacePath: string;
  logger: Pick<ServiceLogger, "info" | "warn">;
}

export interface SettingsBackend {
  get(pluginId: string): Promise<ExtensionSettings>;
  /** Only pushed to subscribers of this plug-in; initial value will not be pushed after subscription. */
  onDidChange(pluginId: string): Event<ExtensionSettings>;
  /** The one who wrote the plug-in user layer settings (§18.1 H1). key is not there userConfig Thrown when the inside or value types do not match invalid-input. */
  update(pluginId: string, input: ExtensionSettingsUpdate): Promise<undefined>;
  /** The user layer settings of the plug-in are saved or reset successfully: when there are subscribers, the current value is read once and pushed. Serialized in calling order. */
  notifyChanged(pluginId: string): void;
  dispose(): void;
}

function describe(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const data = (error as { data?: { code?: unknown } }).data;
    if (typeof data?.code === "string") return data.code;
  }
  return error instanceof Error ? error.name : "unknown";
}

/** The type of value depends on the option type of userConfig: number requires numbers, boolean requires Boolean, and the rest (string, directory, file, unwritten) require strings. */
function matchesOptionType(
  option: PixCodePluginUserConfigOption,
  value: ExtensionSettings["values"][string],
): boolean {
  if (option.type === "number") return typeof value === "number";
  if (option.type === "boolean") return typeof value === "boolean";
  return typeof value === "string";
}

export function createSettingsBackend(deps: SettingsBackendDeps): SettingsBackend {
  const listeners = new Map<string, Set<(settings: ExtensionSettings) => void>>();
  let warnedUnsupported = false;
  let notifyChain: Promise<void> = Promise.resolve();
  let disposed = false;

  /** This plug-in in the user view (same manifest directory as the static table): manifest default values, userConfig and non-sensitive configured values. */
  const readPlugin = async (pluginId: string) => {
    const result = await deps.pluginManagement.listPlugins({
      workspacePath: deps.inventoryWorkspacePath,
      configScope: "user",
    });
    const plugin = result.plugins.find((candidate) => candidate.id === pluginId);
    if (!plugin) throw new ExtensionError("internal", `plugin is not installed: ${pluginId}`);
    return plugin;
  };

  /** Old CLI: list defaults (non-sensitive keys) ⊕ configuredOptions (plugins/list filtered for sensitive values). */
  const readNonSensitive = async (pluginId: string): Promise<ExtensionSettings> => {
    const plugin = await readPlugin(pluginId);
    const values: ExtensionSettings["values"] = {};
    for (const [key, option] of Object.entries(plugin.userConfig ?? {})) {
      if (option.sensitive !== true && option.default !== undefined) values[key] = option.default;
    }
    return { values: { ...values, ...plugin.configuredOptions } };
  };

  const get = async (pluginId: string): Promise<ExtensionSettings> => {
    let result: Awaited<ReturnType<PluginUserOptionsReader["readPluginUserOptions"]>>;
    try {
      result = deps.reader
        ? await deps.reader.readPluginUserOptions({ pluginId })
        : { supported: false };
    } catch (error) {
      // The error only contains the plug-in id and error code; the CLI error message itself does not contain a value.
      deps.logger.warn(undefined, `settings read failed plugin=${pluginId} (${describe(error)})`);
      throw new ExtensionError("internal", `settings are not available: ${pluginId}`);
    }
    if (result.supported) return { values: result.values };
    if (!warnedUnsupported) {
      warnedUnsupported = true;
      deps.logger.warn(
        undefined,
        "plugins/readUserOptions is not supported by this CLI; settings.get returns non-sensitive values only",
      );
    }
    return readNonSensitive(pluginId);
  };

  const update = async (pluginId: string, input: ExtensionSettingsUpdate): Promise<undefined> => {
    const userConfig = (await readPlugin(pluginId)).userConfig ?? {};
    const values = input.values ?? {};
    const clear = input.clear ?? [];
    // The CLI does not verify that the key belongs to the manifest (it will be written as-is), so reject by userConfig here. The information only lists the key name, without the value.
    const unknown = [...new Set([...Object.keys(values), ...clear])].filter(
      (key) => !Object.hasOwn(userConfig, key),
    );
    if (unknown.length > 0) {
      throw new ExtensionError(
        "invalid-input",
        `settings.update: not in this plugin's userConfig: ${unknown.join(", ")}`,
      );
    }
    const mismatched = Object.entries(values)
      .filter(([key, value]) => !matchesOptionType(userConfig[key]!, value))
      .map(([key]) => key);
    if (mismatched.length > 0) {
      throw new ExtensionError(
        "invalid-input",
        `settings.update: value type does not match userConfig: ${mismatched.join(", ")}`,
      );
    }
    try {
      // Save the same service and scope as the settings page: CLI writes sensitive keys into private files according to the list; the success signal triggers onDidChange.
      await deps.pluginManagement.configurePlugin({
        workspacePath: deps.inventoryWorkspacePath,
        pluginId,
        options: values,
        ...(clear.length > 0 ? { clearOptionKeys: clear } : {}),
        scope: "user",
      });
    } catch (error) {
      deps.logger.warn(undefined, `settings update failed plugin=${pluginId} (${describe(error)})`);
      throw new ExtensionError("internal", `settings could not be saved: ${pluginId}`);
    }
    deps.logger.info(
      undefined,
      `settings update plugin=${pluginId} keys=${Object.keys(values).length} cleared=${clear.length}`,
    );
    return undefined;
  };

  return {
    get,
    update,
    onDidChange: (pluginId) =>
      ((listener: (settings: ExtensionSettings) => void): IDisposable => {
        let set = listeners.get(pluginId);
        if (!set) {
          set = new Set();
          listeners.set(pluginId, set);
        }
        set.add(listener);
        return {
          dispose() {
            const current = listeners.get(pluginId);
            current?.delete(listener);
            if (current?.size === 0) listeners.delete(pluginId);
          },
        };
      }) satisfies Event<ExtensionSettings>,
    notifyChanged(pluginId) {
      if (disposed) return;
      // Serial: Read the value first and then push it. The last value is ranked after the previous one. The last value received by the subscriber is always the latest value.
      notifyChain = notifyChain.then(async () => {
        const subscribers = listeners.get(pluginId);
        if (disposed || !subscribers?.size) {
          deps.logger.info(undefined, `settings changed plugin=${pluginId} subscribers=0`);
          return;
        }
        const settings = await get(pluginId).catch(() => null);
        if (!settings || disposed) return;
        const current = [...(listeners.get(pluginId) ?? [])];
        deps.logger.info(
          undefined,
          `settings changed plugin=${pluginId} keys=${Object.keys(settings.values).length} subscribers=${current.length}`,
        );
        for (const listener of current) listener(settings);
      });
    },
    dispose() {
      disposed = true;
      listeners.clear();
    },
  };
}
