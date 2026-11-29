import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { sourceServerReleaseDescriptorSchema } from "@pixcode/shared";
import { clearAppData, seedSettings } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  openSSHRemoteDialog,
  readHostProcesses,
  readSSHRuntimeConfig,
  runSSHCommand,
  selectSSHRemoteDirectory,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
} from "#e2e/helpers/ssh-remote-p0";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  startRemoteAssetHttpProxy,
  type RemoteAssetHttpProxy,
} from "#e2e/helpers/remote-asset-http-proxy";

const CASE_MARKER = "E2E_SSH_LOCAL_DOWNLOAD_PROXY";
const FAKE_CDN_HOST = "remote-assets.e2e.invalid";
// Return to desktop from the current spec and avoid locating mock-cdn to the root directory of the warehouse.
const DESKTOP_ROOT = resolve(import.meta.dirname, "../../../../..");
const MOCK_CDN_ROOT = join(DESKTOP_ROOT, "mock-cdn");
const PROXY_NO_PROXY = [
  "localhost",
  "127.0.0.1",
  "::1",
  ".aminer.cn",
  ".anthropic.com",
  ".z.ai",
  ".codegeex.cn",
  ".z.ai",
  ".pixcode-ai.com",
  "js.stripe.com",
].join(",");

describe(`${CASE_MARKER}: SSH local downloads honor the app proxy`, () => {
  let proxy: RemoteAssetHttpProxy | null = null;
  const cacheDir = resolveE2ERuntimePath(CASE_MARKER, "cache");
  const artifactDir = resolve(
    process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/local-download-proxy",
  );

  after(async () => {
    try {
      await mkdir(artifactDir, { recursive: true });
      await writeFile(
        join(artifactDir, "proxy-request-paths.json"),
        JSON.stringify({ proxyRequestPaths: proxy?.requestPaths ?? [] }, null, 2),
      );
      await browser.electron.restoreAllMocks();
      await clearAppData();
    } finally {
      await proxy?.close();
      await rm(cacheDir, { recursive: true, force: true });
    }
  });

  it("SSH-P0-CONN-04 Source Server descriptor/archive installed via explicit proxy", async function () {
    this.timeout(20 * 60_000);
    // Reason for the bug: Modifying process.env by the worker cannot affect the Electron created by chromedriver; it must be set before WDIO is started.
    expect(process.env.PIXCODE_DEV_REMOTE_ASSET_USE_CDN).toBe("1");
    expect(process.env.PIXCODE_REMOTE_ASSET_CDN_BASE_URL).toBe(`http://${FAKE_CDN_HOST}`);
    expect(process.env.PIXCODE_REMOTE_ASSET_CACHE_DIR).toBe(cacheDir);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];
    const cleanTarget = await runSSHCommand(
      config,
      'test ! -e "$HOME/.pixcode/server/current.json"',
    );
    expect(cleanTarget.code).toBe(0);
    const { version } = JSON.parse(
      await readFile(resolve(DESKTOP_ROOT, "../../package.json"), "utf8"),
    ) as { version: string };
    const descriptor = sourceServerReleaseDescriptorSchema.parse(
      JSON.parse(
        await readFile(
          join(MOCK_CDN_ROOT, "releases", version, "source-server-release.json"),
          "utf8",
        ),
      ),
    );
    proxy = await startRemoteAssetHttpProxy({
      expectedHost: FAKE_CDN_HOST,
      mockCdnRoot: MOCK_CDN_ROOT,
    });
    await rm(cacheDir, { recursive: true, force: true });
    await seedSettings({ httpProxy: proxy.proxyUrl, httpProxyNoProxy: PROXY_NO_PROXY });
    await reloadElectronSessionPreservingBrowserProfile(browser);
    await prepareV4ConversationE2E({ skipProvider: true });
    const initialHosts = await readHostProcesses();
    expect(initialHosts).toHaveLength(1);

    await openSSHRemoteDialog(CASE_MARKER);
    await fillSSHPasswordSettings(config);
    await clickLastEnabledSSHDialogButton(CASE_MARKER);
    // The first connection is successfully stopped on the directory page; the current directory selection process is reused without waiting for the deactivated chat without items.
    expect(await waitForSSHDirectoryStep(CASE_MARKER)).toBe("directory");
    await selectSSHRemoteDirectory(workspacePath, CASE_MARKER);
    const tab = await waitForRemoteTab({ caseMarker: CASE_MARKER, expectedPath: workspacePath });
    expect(tab.remoteSessionId).toBeTruthy();
    expect(tab.secretPersistedInTab).toBe(false);
    const installed = await runSSHCommand(config, 'cat "$HOME/.pixcode/server/current.json"');
    expect(installed.code).toBe(0);
    const current = JSON.parse(installed.stdout) as { archiveSha256: string };
    const archive = descriptor.archives.find((item) => item.sha256 === current.archiveSha256);
    expect(archive).toBeDefined();
    expect(proxy.requestPaths).toContain(`/${version}/source-server-release.json`);
    expect(proxy.requestPaths.some((path) => path.endsWith(`/${archive!.fileName}`))).toBe(true);
    expect(await readHostProcesses()).toEqual(initialHosts);
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      join(artifactDir, "installed-release.json"),
      JSON.stringify(
        {
          version,
          archiveSha256: current.archiveSha256,
          workspacePath,
          remoteSessionId: tab.remoteSessionId,
        },
        null,
        2,
      ),
    );
    await browser.saveScreenshot(join(artifactDir, "connected.png"));
  });
});
