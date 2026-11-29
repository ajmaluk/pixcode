import type { McpAppInstance } from "@pixcode/shared/mcp-apps";
import { createHash } from "node:crypto";
import type { PluginUiPluginScope, PluginUiPrepareSandboxParams } from "./contract.js";

/** The account context of the Host comes from the credential owner; it does not receive the account or access token passed in by the page. */
export function createPluginUiAccountBindings(deps: {
  readAccount(): Promise<unknown>;
  open(params: PluginUiPrepareSandboxParams & { accountContext: string }): Promise<McpAppInstance>;
  close(params: PluginUiPluginScope): Promise<void>;
}) {
  let revision = 0;
  const active = new Map<string, PluginUiPluginScope>();
  const close = async (params: PluginUiPluginScope) => {
    active.delete(params.instance.token);
    await deps.close(params);
  };
  return {
    async open(params: PluginUiPrepareSandboxParams) {
      const captured = revision;
      const accountContext = createHash("sha256")
        .update(JSON.stringify(await deps.readAccount()))
        .digest("hex");
      if (captured !== revision) throw new Error("MCP App account changed during initialization");
      const instance = await deps.open({ ...params, accountContext });
      const bound = { ...params, instance };
      if (captured !== revision) {
        await deps.close(bound);
        throw new Error("MCP App account changed during initialization");
      }
      active.set(instance.token, bound);
      return instance;
    },
    close,
    invalidate() {
      // Invalidate open in transit first; unregistering old credentials only affects its own Agent generation.
      revision++;
      for (const bound of active.values()) void deps.close(bound).catch(() => undefined);
      active.clear();
    },
  };
}
