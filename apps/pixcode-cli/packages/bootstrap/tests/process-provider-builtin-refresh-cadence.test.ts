import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  NodePixCodeBuiltinProviderConfigSource,
  PixCodeBuiltinRemoteSynchronizer,
  PIXCODE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE_ENV,
  PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV,
  PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV,
  downloadPixCodeBuiltinRelease,
  type PixCodeBuiltinRefreshEvent,
} from "@pixcode/provider-node";
import { createSharedPixCodeCredentialStore } from "@pixcode/adapters/auth";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startProcessProviderRegistryRuntime } from "../src/app/process-provider-registry-runtime.js";

const CLIENT_CONFIG_PATH = "/api/v1/client/configs?";
const ENDPOINT = "https://pixcode-control.example.com";
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
// Each example is started through real file locking, atomic writing, and Registry; the default value of 5 seconds is not enough when running with full concurrency.
const CASE_TIMEOUT_MS = 30_000;

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      // There may still be tail writes after dispose when running the standalone CLI; retry to avoid ENOTEMPTY failing the cleanup.
      .map((directory) => rm(directory, { force: true, recursive: true, maxRetries: 10 })),
  );
});

/** Controllable first hop/CDN server: URL, interval and Release revision can all be changed midway through the use case. */
async function createRemote() {
  const root = await mkdtemp(join(tmpdir(), "pixcode-builtin-cadence-"));
  temporaryDirectories.push(root);
  const builtin = JSON.parse(
    await readFile(
      new URL("../../../../../config/provider/pixcode-builtin.json", import.meta.url),
      "utf8",
    ),
  ) as { revision: number };
  const bundled = join(root, "bundled.json");
  const active = join(root, "active.json");
  await writeFile(bundled, JSON.stringify(builtin));
  await writeFile(active, JSON.stringify(builtin));
  const remote: {
    url: string | undefined;
    intervalSeconds: unknown;
    revision: number;
    cdnStatus: number;
  } = {
    url: "https://cdn.example.com/release-1.json",
    intervalSeconds: 60,
    revision: builtin.revision + 1,
    cdnStatus: 200,
  };
  const configRequests: string[] = [];
  const cdnRequests: string[] = [];
  // Suspend the first hop to simulate "the user clicks refresh when automatic refresh is being requested".
  let configGate: Promise<void> | undefined;
  const request = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes(CLIENT_CONFIG_PATH)) {
      configRequests.push(url);
      await configGate;
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            configs: {
              ...(remote.url ? { builtin_provider_config_json: remote.url } : {}),
              ...(remote.intervalSeconds === undefined
                ? {}
                : { clientConfigRefreshIntervalSeconds: remote.intervalSeconds }),
            },
          },
        }),
      );
    }
    cdnRequests.push(url);
    if (remote.cdnStatus !== 200) return new Response("unavailable", { status: remote.cdnStatus });
    return new Response(JSON.stringify({ ...builtin, revision: remote.revision }));
  });
  return {
    root,
    bundled,
    active,
    controlFile: join(root, "pixcode-builtin-refresh.json"),
    remote,
    request,
    configRequests,
    cdnRequests,
    holdConfig() {
      let release!: () => void;
      configGate = new Promise<void>((resolve) => {
        release = resolve;
      });
      return () => {
        configGate = undefined;
        release();
      };
    },
  };
}

async function readControl(file: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
}

describe("Built-in remote refresh rhythm", () => {
  async function createSynchronizer(remote: Awaited<ReturnType<typeof createRemote>>) {
    const clock = { now: 1_800_000_000_000 };
    const source = new NodePixCodeBuiltinProviderConfigSource({
      bundledFilePath: remote.bundled,
      activeFilePath: remote.active,
      watch: false,
    });
    await source.read();
    const synchronizer = new PixCodeBuiltinRemoteSynchronizer({
      source,
      controlFilePath: remote.controlFile,
      resolveEndpointKey: () => ENDPOINT,
      now: () => clock.now,
      fetchRelease: (endpointOrigin, signal, options) =>
        downloadPixCodeBuiltinRelease({
          endpointOrigin,
          signal,
          appVersion: "0.0.0-test",
          platform: "test",
          request: remote.request,
          ...(options?.reuseUrl ? { reuseUrl: options.reuseUrl } : {}),
        }),
    });
    return {
      clock,
      synchronizer,
      dispose() {
        synchronizer.dispose();
        source.dispose();
      },
    };
  }

  it("The success interval follows the first hop configuration and starts counting from this round", async () => {
    const remote = await createRemote();
    const { clock, synchronizer, dispose } = await createSynchronizer(remote);
    try {
      const startedAt = clock.now;
      expect(await synchronizer.refresh()).toBe("updated");
      const control = await readControl(remote.controlFile);
      expect(control.nextEligibleAt).toBe(startedAt + MINUTE_MS);
      expect(control.releaseUrl).toBe(remote.remote.url);
      expect(control.releaseDownloadedAt).toBe(startedAt);
    } finally {
      dispose();
    }
  }, CASE_TIMEOUT_MS);

  it("There is a 5-second tolerance for expiration judgment, and no request will be sent before expiration.", async () => {
    const remote = await createRemote();
    const { clock, synchronizer, dispose } = await createSynchronizer(remote);
    try {
      const startedAt = clock.now;
      await synchronizer.refresh();
      clock.now = startedAt + 30_000;
      expect(await synchronizer.refresh()).toBe("skipped");
      expect(remote.configRequests).toHaveLength(1);
      // The phase of the 60-second timer may be hundreds of milliseconds earlier than the expiration time; the tolerance guarantees that a configuration of 1 minute will not degenerate into 2 minutes.
      clock.now = startedAt + 56_000;
      expect(await synchronizer.refresh()).toBe("unchanged");
      expect(remote.configRequests).toHaveLength(2);
      expect((await readControl(remote.controlFile)).nextEligibleAt).toBe(
        startedAt + 56_000 + MINUTE_MS,
      );
    } finally {
      dispose();
    }
  }, CASE_TIMEOUT_MS);

  it("Skip CDN when the URL does not change; re-download when the URL changes, exceeds one hour, or force", async () => {
    const remote = await createRemote();
    const { clock, synchronizer, dispose } = await createSynchronizer(remote);
    try {
      const startedAt = clock.now;
      expect(await synchronizer.refresh()).toBe("updated");
      expect(remote.cdnRequests).toHaveLength(1);

      clock.now = startedAt + MINUTE_MS;
      expect(await synchronizer.refresh()).toBe("unchanged");
      expect(remote.configRequests).toHaveLength(2);
      expect(remote.cdnRequests).toHaveLength(1);
      // Skipping the CDN cannot refresh the "last download time", otherwise the same URL will never be downloaded again.
      expect((await readControl(remote.controlFile)).releaseDownloadedAt).toBe(startedAt);

      expect(await synchronizer.refresh({ force: true })).toBe("unchanged");
      expect(remote.cdnRequests).toHaveLength(2);

      clock.now = startedAt + HOUR_MS + MINUTE_MS;
      expect(await synchronizer.refresh()).toBe("unchanged");
      expect(remote.cdnRequests).toHaveLength(3);

      remote.remote.url = "https://cdn.example.com/release-2.json";
      remote.remote.revision += 1;
      clock.now += MINUTE_MS;
      expect(await synchronizer.refresh()).toBe("updated");
      expect(remote.cdnRequests.at(-1)).toBe(remote.remote.url);
      expect((await readControl(remote.controlFile)).releaseUrl).toBe(remote.remote.url);
    } finally {
      dispose();
    }
  }, CASE_TIMEOUT_MS);

  it("The expiration round of the one-hour interval is slightly earlier than one hour, so I also bought the CDN again.", async () => {
    const remote = await createRemote();
    remote.remote.intervalSeconds = 3600;
    const { clock, synchronizer, dispose } = await createSynchronizer(remote);
    try {
      const startedAt = clock.now;
      expect(await synchronizer.refresh()).toBe("updated");
      expect(remote.cdnRequests).toHaveLength(1);
      // Checking the phase of the timer may make the expiration round hundreds of milliseconds earlier than an hour; the re-opening must use the same tolerance as the expiry judgment.
      // Otherwise, the URL will still be reused in this round, and the next round will be postponed for another hour. The coverage of the same URL will not take effect for up to two hours.
      clock.now = startedAt + HOUR_MS - 1_000;
      expect(await synchronizer.refresh()).toBe("unchanged");
      expect(remote.cdnRequests).toHaveLength(2);
      expect((await readControl(remote.controlFile)).releaseDownloadedAt).toBe(clock.now);
    } finally {
      dispose();
    }
  }, CASE_TIMEOUT_MS);

  it("Manual force when normal refresh is in progress: wait for it to end and then force download again, and concurrent forces are merged into one", async () => {
    const remote = await createRemote();
    const { clock, synchronizer, dispose } = await createSynchronizer(remote);
    try {
      expect(await synchronizer.refresh()).toBe("updated");
      clock.now += MINUTE_MS;
      // An expired ordinary refresh will reuse the URL and skip the CDN; suspend its first hop and click "Refresh" on the way.
      const release = remote.holdConfig();
      const normal = synchronizer.refresh();
      await vi.waitFor(() => expect(remote.configRequests).toHaveLength(2));
      const forced = synchronizer.refresh({ force: true });
      expect(synchronizer.refresh({ force: true })).toBe(forced);
      release();
      expect(await normal).toBe("unchanged");
      expect(await forced).toBe("unchanged");
      expect(remote.configRequests).toHaveLength(3);
      expect(remote.cdnRequests).toHaveLength(2);
      expect((await readControl(remote.controlFile)).releaseDownloadedAt).toBe(clock.now);
    } finally {
      dispose();
    }
  }, CASE_TIMEOUT_MS);

  it("If the interval is out of bounds, press the upper and lower limits. If the interval is missing or illegal, press one hour.", async () => {
    const remote = await createRemote();
    const { clock, synchronizer, dispose } = await createSynchronizer(remote);
    const expectInterval = async (intervalSeconds: unknown, expectedMs: number) => {
      remote.remote.intervalSeconds = intervalSeconds;
      clock.now += 2 * HOUR_MS;
      const startedAt = clock.now;
      await synchronizer.refresh();
      expect((await readControl(remote.controlFile)).nextEligibleAt).toBe(startedAt + expectedMs);
    };
    try {
      await expectInterval(5, MINUTE_MS);
      await expectInterval(999_999, HOUR_MS);
      await expectInterval(90.9, 90_000);
      await expectInterval(undefined, HOUR_MS);
      await expectInterval("60", HOUR_MS);
      await expectInterval(-1, HOUR_MS);
    } finally {
      dispose();
    }
  }, CASE_TIMEOUT_MS);

  it("When the issued address is revoked, it will be recorded as missing and the URL will be cleared; if the download fails, the last URL will be retained and retreated.", async () => {
    const remote = await createRemote();
    const { clock, synchronizer, dispose } = await createSynchronizer(remote);
    try {
      await synchronizer.refresh();
      const firstUrl = remote.remote.url;

      remote.remote.url = "https://cdn.example.com/release-broken.json";
      remote.remote.cdnStatus = 500;
      clock.now += MINUTE_MS;
      const failedAt = clock.now;
      await expect(synchronizer.refresh()).rejects.toThrow("PixCode Built-in cdn: HTTP 500");
      const failed = await readControl(remote.controlFile);
      expect(failed.failureCount).toBe(1);
      expect(failed.nextEligibleAt).toBe(failedAt + MINUTE_MS);
      expect(failed.releaseUrl).toBe(firstUrl);

      remote.remote.url = undefined;
      clock.now += 2 * MINUTE_MS;
      const missingAt = clock.now;
      expect(await synchronizer.refresh()).toBe("missing");
      const missing = await readControl(remote.controlFile);
      expect(missing.failureCount).toBe(0);
      expect(missing.nextEligibleAt).toBe(missingAt + MINUTE_MS);
      expect(missing.releaseUrl).toBeUndefined();
    } finally {
      dispose();
    }
  }, CASE_TIMEOUT_MS);

  it("The independent CLI is scheduled according to the server interval when running, and the URL remains unchanged during expiration review and the CDN is not downloaded.", async () => {
    const remote = await createRemote();
    const events: PixCodeBuiltinRefreshEvent[] = [];
    const credentialStore = createSharedPixCodeCredentialStore({
      env: { PIXCODE_DATA_BASE_DIR: remote.root },
    });
    const env = {
      [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: remote.active,
      [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: join(remote.root, "personal.json"),
      [PIXCODE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE_ENV]: remote.bundled,
    };
    const start = () =>
      startProcessProviderRegistryRuntime(env, {
        standalone: {
          credentialStore,
          request: remote.request,
          legacyCliUserConfigFilePath: join(remote.root, "absent.json"),
          onBuiltinRefreshResult: (event) => events.push(event),
        },
      });

    const before = Date.now();
    const first = await start();
    try {
      await vi.waitFor(() => expect(events.map((event) => event.result)).toEqual(["updated"]));
      const control = await readControl(remote.controlFile);
      expect(control.nextEligibleAt as number).toBeGreaterThanOrEqual(before + MINUTE_MS);
      expect(control.nextEligibleAt as number).toBeLessThanOrEqual(Date.now() + MINUTE_MS);
      expect(control.releaseUrl).toBe(remote.remote.url);
    } finally {
      first.dispose();
    }

    // Simulate the next scheduled check: only advance the expiration time and retain the last downloaded URL record.
    await writeFile(
      remote.controlFile,
      JSON.stringify({ ...(await readControl(remote.controlFile)), nextEligibleAt: 0 }),
    );
    const second = await start();
    try {
      await vi.waitFor(() => expect(events).toHaveLength(2));
      expect(events[1]?.result).toBe("unchanged");
      expect(remote.configRequests).toHaveLength(2);
      expect(remote.cdnRequests).toHaveLength(1);
    } finally {
      second.dispose();
    }
  }, CASE_TIMEOUT_MS);
});
