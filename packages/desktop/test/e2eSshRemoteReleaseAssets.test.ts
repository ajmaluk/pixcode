import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";

import {
  ensureSshRemoteReleaseAssets,
  resolveSshRemoteReleaseScope,
  type SshRemoteReleasePrepareRequest,
} from "./e2e/helpers/e2e-ssh-remote-release-assets.js";

const RELEASE_DIR = "/repo/packages/desktop/mock-cdn/releases/3.12.0";
const DESCRIPTOR_PATH = `${RELEASE_DIR}/source-server-release.json`;
// with stage:remote-assets(remoteAssetRelease.ts collectSourceServerRemoteReleaseArchives)
// The actual products are consistent: the descriptor is finally written atomically, and the four archives are named according to target.
const RELEASE_FILES = [
  "source-server-release.json",
  "pixcode-server-linux-x64.tar.gz",
  "pixcode-server-linux-arm64.tar.gz",
  "pixcode-server-darwin-x64.tar.gz",
  "pixcode-server-darwin-arm64.tar.gz",
];

function normalize(path: string) {
  // The delimiter of join changes with the platform, and fake IO is unified and normalized into posix form to ensure cross-OS stability.
  return path.split("\\").join("/");
}

function descriptor(targets: string[]) {
  return JSON.stringify({
    schemaVersion: 1,
    version: "3.12.0",
    archives: targets.map((target) => ({
      target,
      version: "3.12.0",
      fileName: `pixcode-server-${target}.tar.gz`,
      sha256: "a".repeat(64),
      sizeBytes: 1024,
      urls: [`pixcode-server-${target}.tar.gz`],
    })),
  });
}

/** Fake implementation of release directory: exists/readText reads the same memory file table, and prepare can rewrite it. */
function createFakeRelease(files: Record<string, string>) {
  const table = new Map(
    Object.entries(files).map(([name, text]) => [`${RELEASE_DIR}/${name}`, text]),
  );
  return {
    table,
    exists: vi.fn(async (path: string) => table.has(normalize(path))),
    writeText: vi.fn(async (path: string, text: string) => {
      table.set(normalize(path), text);
    }),
    readText: vi.fn(async (path: string) => {
      const text = table.get(normalize(path));
      if (text === undefined) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
      return text;
    }),
  };
}

const ALL_TARGETS = ["linux-x64", "linux-arm64", "darwin-x64", "darwin-arm64"];

/** Complete release on all platforms: descriptor registers four targets and four archives. */
function completeAllRelease(): Record<string, string> {
  return {
    ...Object.fromEntries(RELEASE_FILES.map((name) => [name, "archive"])),
    "source-server-release.json": descriptor(ALL_TARGETS),
  };
}

describe("ensureSshRemoteReleaseAssets (default is determined by all platforms)", () => {
  it.each([undefined, "previous-commit", "current-commit"])(
    "only reuses complete CI archives built for the current revision (receipt=%s)",
    async (receipt) => {
      const files = completeAllRelease();
      if (receipt) files[".e2e-build-revision"] = receipt;
      const fixture = createFakeRelease(files);
      const prepareReleaseAssets = vi.fn();
      const prepared = await ensureSshRemoteReleaseAssets({
        ...fixture,
        releaseDir: RELEASE_DIR,
        buildRevision: "current-commit",
        prepareReleaseAssets,
      });
      expect(prepared).toBe(receipt !== "current-commit");
      expect(prepareReleaseAssets).toHaveBeenCalledTimes(receipt === "current-commit" ? 0 : 1);
      expect(fixture.table.get(`${RELEASE_DIR}/.e2e-build-revision`)).toBe("current-commit");
    },
  );

  it("invalidates the old receipt before prepare so a failed build cannot be reused", async () => {
    const files = completeAllRelease();
    delete files[RELEASE_FILES.at(-1)!];
    const fixture = createFakeRelease({ ...files, ".e2e-build-revision": "current-commit" });
    const options = { ...fixture, releaseDir: RELEASE_DIR, buildRevision: "current-commit" };
    await expect(
      ensureSshRemoteReleaseAssets({
        ...options,
        prepareReleaseAssets: async () => {
          fixture.table.set(`${RELEASE_DIR}/${RELEASE_FILES.at(-1)}`, "partial");
          throw new Error("build interrupted");
        },
      }),
    ).rejects.toThrow("build interrupted");
    expect(fixture.table.get(`${RELEASE_DIR}/.e2e-build-revision`)).toBe("");
    const prepareReleaseAssets = vi.fn();
    expect(await ensureSshRemoteReleaseAssets({ ...options, prepareReleaseAssets })).toBe(true);
    expect(prepareReleaseAssets).toHaveBeenCalledOnce();
    expect(fixture.table.get(`${RELEASE_DIR}/.e2e-build-revision`)).toBe("current-commit");
  });

  it("skips prepare when the descriptor lists all four targets and their archives exist", async () => {
    const prepareReleaseAssets = vi.fn();

    const prepared = await ensureSshRemoteReleaseAssets({
      ...createFakeRelease(completeAllRelease()),
      prepareReleaseAssets,
      releaseDir: RELEASE_DIR,
    });

    expect(prepared).toBe(false);
    expect(prepareReleaseAssets).not.toHaveBeenCalled();
  });

  it("does not treat legacy manifest-<platform>.json files as a complete release", async () => {
    // Root cause of the bug: The branch switched the remote release to the descriptor+archive layout and deleted it.
    // scripts/prepare-prebuilds.mjs, but the helper incorporated by staging still uses four manifests as completion sentinels.
    // The new layout will always be judged as "incomplete"; the residual directory of the old layout can no longer be regarded as available for release.
    const release = createFakeRelease(
      Object.fromEntries(
        ["linux-arm64", "linux-x64", "darwin-arm64", "darwin-x64"].map((platform) => [
          `manifest-${platform}.json`,
          "{}",
        ]),
      ),
    );
    const prepareReleaseAssets = vi.fn(() => {
      for (const [name, text] of Object.entries(completeAllRelease()))
        release.table.set(`${RELEASE_DIR}/${name}`, text);
    });

    const prepared = await ensureSshRemoteReleaseAssets({
      ...release,
      prepareReleaseAssets,
      releaseDir: RELEASE_DIR,
    });

    expect(prepared).toBe(true);
    expect(prepareReleaseAssets).toHaveBeenCalledOnce();
  });

  it("re-prepares when the release dir exists but the descriptor is missing", async () => {
    // Review regression (issueId Q-a2867155a0ed0492e7f5): When the directory existence is idempotent, prepare is canceled midway
    // Remaining work-in-progress directories will permanently skip self-healing. beginSourceServerRemoteReleaseGeneration at the beginning
    // Deletion of the descriptor and collection must be completed before rewriting, so the missing descriptor means it is incomplete.
    const files = completeAllRelease();
    delete files["source-server-release.json"];
    const release = createFakeRelease(files);
    const prepareReleaseAssets = vi.fn(() => {
      release.table.set(DESCRIPTOR_PATH, descriptor(ALL_TARGETS));
    });

    const prepared = await ensureSshRemoteReleaseAssets({
      ...release,
      prepareReleaseAssets,
      releaseDir: RELEASE_DIR,
    });

    expect(prepared).toBe(true);
    expect(prepareReleaseAssets).toHaveBeenCalledOnce();
  });

  it("runs the full-platform entry without env overrides when nothing is declared", async () => {
    // When "Linux only" is not declared (server queue, CI), the original behavior is maintained: the full platform entry is called, and PIXCODE_ENV is not changed.
    const release = createFakeRelease({});
    const prepareReleaseAssets = vi.fn((_request: SshRemoteReleasePrepareRequest) => {
      for (const [name, text] of Object.entries(completeAllRelease()))
        release.table.set(`${RELEASE_DIR}/${name}`, text);
    });

    const prepared = await ensureSshRemoteReleaseAssets({
      ...release,
      prepareReleaseAssets,
      releaseDir: RELEASE_DIR,
    });

    expect(prepared).toBe(true);
    expect(prepareReleaseAssets).toHaveBeenCalledExactlyOnceWith({
      script: "prepare:remote-assets",
      env: {},
      args: [],
    });
  });

  it("stays fail-closed and names the missing archives when prepare does not complete", async () => {
    const prepareReleaseAssets = vi.fn();
    const release = createFakeRelease({
      "source-server-release.json": descriptor(ALL_TARGETS),
      "pixcode-server-linux-x64.tar.gz": "x64",
    });

    await expect(
      ensureSshRemoteReleaseAssets({
        ...release,
        prepareReleaseAssets,
        releaseDir: RELEASE_DIR,
      }),
    ).rejects.toThrow(
      /prepare:remote-assets.*\/releases\/3\.12\.0.*pixcode-server-linux-arm64\.tar\.gz, pixcode-server-darwin-x64\.tar\.gz, pixcode-server-darwin-arm64\.tar\.gz/u,
    );
    expect(prepareReleaseAssets).toHaveBeenCalledOnce();
  });
});

// Bug root cause (!3777 review CR-02): Linux scope rebuild only replaces two Linux targets, descriptor only registers them,
// The old darwin archive remains in the same directory. The whole platform judgment originally only looked at the existence of the file, and it will be reused when switching back to all.
// The remote darwin installation cannot find the target according to the descriptor and fails in the connection phase. Both ranges must be judged by descriptor.
describe("ensureSshRemoteReleaseAssets (all → linux → all switch)", () => {
  it.each([undefined, "commit-2"])(
    "rebuilds the full release after a Linux-only rebuild left stale darwin archives (revision=%s)",
    async (buildRevision) => {
      const release = createFakeRelease({
        ...completeAllRelease(),
        ".e2e-build-revision": "commit-1",
      });
      const publish = (targets: readonly string[]) => () => {
        // Consistent with the publisher: only the archive of the target of this round is overwritten, and the descriptor only registers the target of this round.
        for (const target of targets)
          release.table.set(`${RELEASE_DIR}/pixcode-server-${target}.tar.gz`, "fresh");
        release.table.set(DESCRIPTOR_PATH, descriptor([...targets]));
      };

      // 1. Linux scope rebuild: darwin archives remain in the directory, but the descriptor no longer registers them.
      await ensureSshRemoteReleaseAssets({
        ...release,
        releaseDir: RELEASE_DIR,
        buildRevision: "commit-2",
        scope: "linux",
        prepareReleaseAssets: publish(["linux-x64", "linux-arm64"]),
      });
      expect(release.table.has(`${RELEASE_DIR}/pixcode-server-darwin-x64.tar.gz`)).toBe(true);

      // 2. Switch back to the full platform: Even if the receipt matches (or the local machine does not transmit the submission), it must be rebuilt.
      const prepareAll = vi.fn(publish(ALL_TARGETS));
      const prepared = await ensureSshRemoteReleaseAssets({
        ...release,
        releaseDir: RELEASE_DIR,
        buildRevision,
        prepareReleaseAssets: prepareAll,
      });

      expect(prepared).toBe(true);
      expect(prepareAll).toHaveBeenCalledOnce();
      const finalDescriptor = JSON.parse(release.table.get(DESCRIPTOR_PATH)!) as {
        archives: Array<{ target: string }>;
      };
      expect(finalDescriptor.archives.map((archive) => archive.target).sort()).toEqual(
        [...ALL_TARGETS].sort(),
      );
    },
  );
});

// Bug root cause (!3777 review CR-01 second round): when PIXCODE_E2E_SKIP_AGENT_BUILD=1, onPrepare does not build the agent, only checks the entry
// exists; if the packager still skips the agent reconstruction of the first target, it will enter the old bundle in the workspace into the archive, and then write the current
// Submit the receipt, and then reuse the wrong version of the package with the same submission. Only the agent that has actually been built in this round of onPrepare can be skipped.
describe("ensureSshRemoteReleaseAssets (whether the packager reuses this round of agents)", () => {
  it.each([
    [true, ["--skip-agent-build"]],
    [false, []],
    [undefined, []],
  ])("agentBundleBuiltThisRun=%s → prepare args %j", async (agentBundleBuiltThisRun, args) => {
    const release = createFakeRelease({ ".e2e-build-revision": "commit-0" });
    const prepareReleaseAssets = vi.fn((_request: SshRemoteReleasePrepareRequest) => {
      for (const [name, text] of Object.entries(completeAllRelease()))
        release.table.set(`${RELEASE_DIR}/${name}`, text);
    });

    await ensureSshRemoteReleaseAssets({
      ...release,
      releaseDir: RELEASE_DIR,
      buildRevision: "commit-1",
      agentBundleBuiltThisRun,
      prepareReleaseAssets,
    });

    expect(prepareReleaseAssets).toHaveBeenCalledExactlyOnceWith({
      script: "prepare:remote-assets",
      env: {},
      args,
    });
    expect(release.table.get(`${RELEASE_DIR}/.e2e-build-revision`)).toBe("commit-1");
  });
});

describe("ensureSshRemoteReleaseAssets (declaration only Linux)", () => {
  it("accepts a descriptor that lists only the two Linux targets", async () => {
    const release = createFakeRelease({
      "source-server-release.json": descriptor(["linux-x64", "linux-arm64"]),
      "pixcode-server-linux-x64.tar.gz": "x64",
      "pixcode-server-linux-arm64.tar.gz": "arm64",
    });
    const prepareReleaseAssets = vi.fn();

    const prepared = await ensureSshRemoteReleaseAssets({
      ...release,
      prepareReleaseAssets,
      releaseDir: RELEASE_DIR,
      scope: "linux",
    });

    expect(prepared).toBe(false);
    expect(prepareReleaseAssets).not.toHaveBeenCalled();
  });

  it("rebuilds through the Linux entry with PIXCODE_ENV=test, never the full-platform entry", async () => {
    // There is a Linux package on the disk but the descriptor only lists linux-x64: the file cannot be reused just because it exists.
    const release = createFakeRelease({
      "source-server-release.json": descriptor(["linux-x64"]),
      "pixcode-server-linux-x64.tar.gz": "x64",
      "pixcode-server-linux-arm64.tar.gz": "stale",
    });
    const prepareReleaseAssets = vi.fn((_request: SshRemoteReleasePrepareRequest) => {
      release.table.set(DESCRIPTOR_PATH, descriptor(["linux-x64", "linux-arm64"]));
    });

    const prepared = await ensureSshRemoteReleaseAssets({
      ...release,
      prepareReleaseAssets,
      releaseDir: RELEASE_DIR,
      scope: "linux",
    });

    expect(prepared).toBe(true);
    expect(prepareReleaseAssets).toHaveBeenCalledExactlyOnceWith({
      script: "prepare:remote-assets:linux",
      env: { PIXCODE_ENV: "test" },
      args: [],
    });
  });

  it("does not require darwin archives and fails closed when a Linux archive is still missing", async () => {
    const release = createFakeRelease({
      "source-server-release.json": descriptor(["linux-x64", "linux-arm64"]),
      "pixcode-server-linux-x64.tar.gz": "x64",
    });
    const prepareReleaseAssets = vi.fn();

    await expect(
      ensureSshRemoteReleaseAssets({
        ...release,
        prepareReleaseAssets,
        releaseDir: RELEASE_DIR,
        scope: "linux",
      }),
    ).rejects.toThrow(/prepare:remote-assets:linux.*pixcode-server-linux-arm64\.tar\.gz/u);
    expect(prepareReleaseAssets).toHaveBeenCalledOnce();
    expect(prepareReleaseAssets.mock.calls[0]?.[0]?.script).toBe("prepare:remote-assets:linux");
  });

  it("treats an unreadable descriptor as incomplete", async () => {
    const release = createFakeRelease({
      "source-server-release.json": "{not json",
      "pixcode-server-linux-x64.tar.gz": "x64",
      "pixcode-server-linux-arm64.tar.gz": "arm64",
    });
    const prepareReleaseAssets = vi.fn(() => {
      release.table.set(DESCRIPTOR_PATH, descriptor(["linux-x64", "linux-arm64"]));
    });

    expect(
      await ensureSshRemoteReleaseAssets({
        ...release,
        prepareReleaseAssets,
        releaseDir: RELEASE_DIR,
        scope: "linux",
      }),
    ).toBe(true);
  });
});

describe("resolveSshRemoteReleaseScope", () => {
  it("defaults to all and only switches to linux on the explicit declaration", () => {
    expect(resolveSshRemoteReleaseScope({})).toBe("all");
    expect(resolveSshRemoteReleaseScope({ PIXCODE_E2E_REMOTE_RELEASE_SCOPE: " " })).toBe("all");
    expect(resolveSshRemoteReleaseScope({ PIXCODE_E2E_REMOTE_RELEASE_SCOPE: "linux" })).toBe(
      "linux",
    );
    expect(() =>
      resolveSshRemoteReleaseScope({ PIXCODE_E2E_REMOTE_RELEASE_SCOPE: "darwin" }),
    ).toThrow(/PIXCODE_E2E_REMOTE_RELEASE_SCOPE/u);
  });
});

describe("wdio.conf.ts SSH remote assets wiring", () => {
  it("auto-prepares missing remote release assets via the root workspace scripts", async () => {
    const source = await readFile(new URL("../wdio.conf.ts", import.meta.url), "utf8");
    const stageDesktopE2EAppOutput = source.slice(
      source.indexOf("async function prepareSshRemoteReleaseForRun("),
      source.indexOf("function isRendererE2EStoreBridgeCompiled"),
    );

    // Root cause of the bug: After the version bump, the dedicated e2e runner workspace mock-cdn must lack the new version release.
    // Direct fatal will turn each version upgrade into a CI-only failure; it must be automatically prepared first and then fail-closed.
    expect(stageDesktopE2EAppOutput).toContain("await ensureSshRemoteReleaseAssets(");
    expect(stageDesktopE2EAppOutput).not.toContain("SSH remote assets missing");
    // "Only Linux" declares environment variables from the local Docker runner; when not declared, the helper returns the full platform entry.
    expect(stageDesktopE2EAppOutput).toContain("resolveSshRemoteReleaseScope(process.env)");
    expect(stageDesktopE2EAppOutput).toContain("buildRevision: process.env.CI_COMMIT_SHA");
    // Bug root cause: The prepare:remote-assets script in packages/desktop has been deleted along with the legacy asset pipeline.
    // `pnpm --filter @pixcode/desktop prepare:remote-assets` will end with ERR_PNPM_RECURSIVE_RUN_NO_SCRIPT
    // Fails and makes onPrepare fatal; the only valid entry point is the root package.json script (the helper gives the script name).
    // Whether to skip the agent construction of the packager is determined by the helper according to "whether onPrepare of this round is actually built", and the call point only transparently transmits parameters.
    expect(stageDesktopE2EAppOutput).toMatch(
      /runPnpmWorkspaceCommand\(\[request\.script, \.\.\.request\.args\]/u,
    );
    expect(stageDesktopE2EAppOutput).not.toContain('"--skip-agent-build"');
    expect(stageDesktopE2EAppOutput).toContain("agentBundleBuiltThisRun");
    expect(stageDesktopE2EAppOutput).not.toMatch(/@pixcode\/desktop",\s*"prepare:remote-assets/u);
    // The prepare call point must have timeoutMs: when the download/build on CI hangs, onPrepare can fail to exit.
    // Instead of occupying a dedicated runner until the job globally times out. (There is only one pnpm call to prepare in this snippet.)
    expect(stageDesktopE2EAppOutput).toContain("timeoutMs: ");
    expect(stageDesktopE2EAppOutput).toContain("env: request.env");
  });

  it("prepares the remote release only for scheduled specs that need it, after the single agent build", async () => {
    const source = await readFile(new URL("../wdio.conf.ts", import.meta.url), "utf8");
    const prepareRemote = source.slice(
      source.indexOf("async function prepareSshRemoteReleaseForRun("),
      source.indexOf("function isRendererE2EStoreBridgeCompiled"),
    );
    const appStage = source.slice(
      source.indexOf("async function stageDesktopE2EAppOutput()"),
      source.indexOf("async function prepareSshRemoteReleaseForRun("),
    );
    const onPrepare = source.slice(
      source.indexOf("  async onPrepare() {"),
      source.indexOf("  onWorkerStart(cid"),
    );

    // The criterion is the import relationship of the current round of scheduling spec, not whether the runner is configured with SSH environment variables.
    expect(prepareRemote).toContain("listSpecsRequiringRemoteRelease(");
    expect(prepareRemote).toContain("resolveE2EScheduledSpecFiles(");
    // The directory read by the worker can only be delivered by onPrepare through runnerEnv after the stage.
    expect(prepareRemote).toContain("[REMOTE_RELEASE_DIR_ENV]: E2E_REMOTE_RELEASE_OUTPUT_DIR");
    expect(prepareRemote).toContain("withE2EDesktopBuildLock(");
    expect(appStage).not.toContain("ensureSshRemoteReleaseAssets(");

    // Sub-step timing, agent is built before remote release and only built once.
    for (const phase of [
      '"prepare:desktop-build"',
      '"prepare:agent-build"',
      '"prepare:remote-release"',
      '"prepare:plugin-cache"',
    ])
      expect(source).toContain(phase);
    expect(onPrepare.indexOf("preparePixCodeAgentServer()")).toBeGreaterThan(-1);
    expect(onPrepare.indexOf("preparePixCodeAgentServer()")).toBeLessThan(
      onPrepare.indexOf("prepareSshRemoteReleaseForRun("),
    );
  });
});
