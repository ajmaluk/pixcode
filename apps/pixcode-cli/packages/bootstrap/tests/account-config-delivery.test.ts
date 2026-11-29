import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderConfigMap, createAccountProviderConfigSnapshot } from "@pixcode/provider";
import {
  PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV,
  PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV,
} from "@pixcode/provider-node";
import { pixcodeProtocolMethods } from "@pixcode/shared";
import {
  startProcessProviderRegistryRuntime,
  parseProcessAccountProviderConfigSnapshot,
} from "../src/app/process-provider-registry-runtime.js";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function startRuntime() {
  const directory = await mkdtemp(join(tmpdir(), "account-delivery-"));
  cleanups.push(() => rm(directory, { recursive: true, force: true }));
  const started = await startProcessProviderRegistryRuntime({
    [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: fileURLToPath(
      new URL("../../../../../config/provider/pixcode-builtin.json", import.meta.url),
    ),
    [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: join(directory, "personal.json"),
  });
  cleanups.unshift(async () => started.dispose());
  return started;
}

describe("Managed Worker Account Delivery", () => {
  it("Account B receives B when it arrives first, and still uses A; B is fully applied after the supporting configuration is available.", async () => {
    const started = await startRuntime();
    const registry = started.runtime.registryService;
    const previous = registry.getSnapshot();
    const next = createAccountProviderConfigSnapshot("builtin-B", ProviderConfigMap.empty(), {});
    const server = new PixCodeProtocolAgentServer({
      createPixCodeApp() {
        throw new Error("account delivery must not create a session");
      },
      syncAccountProviderConfig: started.syncAccountProviderConfig,
    });
    expect(
      await server.handleMessage({
        id: 1,
        method: pixcodeProtocolMethods.providerUpdateAccountConfig,
        params: {
          ...next,
          providers: Object.fromEntries(
            [...next.providers.entries()].map(([id, config]) => [id, config.toJSON()]),
          ),
        },
      }),
    ).toMatchObject({
      result: { receivedRevision: next.revision, providerCount: 0, status: "received" },
    });
    expect((await started.accountSource.read()).revision).toBe(next.revision);
    expect(registry.getSnapshot()).toBe(previous);

    const config = await started.runtime.configService.read();
    vi.spyOn(started.runtime.configService, "read").mockResolvedValue({
      ...config,
      revision: "config-B",
      pixcodeBuiltinRevision: "builtin-B",
    });
    await registry.refresh("matching config arrived");
    expect(registry.getSnapshot()?.account.revision).toBe(next.revision);
    expect(registry.getSnapshot()?.config.pixcodeBuiltinRevision).toBe("builtin-B");
  });

  it("After the refresh fails, the same snapshot will still be refreshed if it is resubmitted. It cannot be skipped because the source has been received.", async () => {
    const started = await startRuntime();
    const next = createAccountProviderConfigSnapshot(
      started.snapshot.config.pixcodeBuiltinRevision,
      ProviderConfigMap.empty(),
      {},
    );
    const refresh = vi
      .spyOn(started.runtime.registryService, "refresh")
      .mockRejectedValueOnce(new Error("refresh failed"));
    await expect(started.syncAccountProviderConfig(next)).rejects.toThrow("refresh failed");
    await expect(started.syncAccountProviderConfig(next)).resolves.toBe(false);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(started.runtime.registryService.getSnapshot()?.account.revision).toBe(next.revision);
  });

  it("When an ordinary account has rights but lacks current, it refuses to be delivered and cannot be released easily.", () => {
    expect(() =>
      parseProcessAccountProviderConfigSnapshot({
        revision: "incomplete",
        basedOnPixCodeBuiltinRevision: "builtin-A",
        providers: {
          "account:pixcode-individual-coding-plan": {
            access: { type: "account", entitled: true },
          },
        },
        states: {},
      }),
    ).toThrow("current");
  });

  it.each([
    { providerId: "account:pixcode-individual-coding-plan", entitled: false },
    { providerId: "account:pixcode-offpeak-idle-plan", entitled: true },
  ])("Initial fail-closed and idle times are not imposed current: $providerId", ({ providerId, entitled }) => {
    expect(() =>
      parseProcessAccountProviderConfigSnapshot({
        revision: "allowed",
        basedOnPixCodeBuiltinRevision: "builtin-A",
        states: {},
        providers: { [providerId]: { access: { type: "account", entitled } } },
      }),
    ).not.toThrow();
  });
});
