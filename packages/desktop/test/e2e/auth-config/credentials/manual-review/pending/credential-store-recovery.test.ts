import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { chmod, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
  getE2EAppDataPaths,
  waitForTestIdByDom,
  clickTestIdByDom,
  readE2ECredentialValue,
} from "#e2e/helpers/desktop-app";
import { openSubagentHostWindow } from "#e2e/helpers/subagent-host-window";
import { setRendererViewport, clearRendererViewport } from "#e2e/helpers/renderer-viewport";

async function selectRecoveryLocale(locale: string) {
  await browser.execute((value) => {
    type Fiber = {
      return?: Fiber;
      memoizedProps?: { value?: { setLocalePreference?: (locale: string) => void } };
    };
    for (const element of document.querySelectorAll("div,button")) {
      const key = Object.keys(element).find((name) => name.startsWith("__reactFiber$"));
      for (
        let fiber = key ? (Reflect.get(element, key) as Fiber) : undefined;
        fiber;
        fiber = fiber.return
      ) {
        const context = fiber.memoizedProps?.value;
        if (context?.setLocalePreference) {
          context.setLocalePreference(value);
          return;
        }
      }
    }
    throw new Error("Missing actual locale context");
  }, locale);
}

/**
 * Single-entry login selects channels by region: Chinese defaults to domestic zai_cn, and its polling is only controlled by the fixture cn-ready.
 * The recovery use case relies on hold-poll / enable-poll to suspend and release the old process, so the global zone zai is explicitly selected before logging in.
 */
async function selectGlobalLoginRegion() {
  // Switching areas will switch the interface language and re-render at the same time, and re-read from the DOM each time to avoid holding invalid nodes.
  const readRegion = () =>
    browser.execute(
      () => document.querySelector('[data-testid="login-region-switch"]')?.textContent ?? "",
    );
  await waitForTestIdByDom("login-region-switch", { timeout: 30000 });
  if ((await readRegion()).includes("Global")) await clickTestIdByDom("login-region-switch");
  let text = "";
  // zh-CN locale copy: the region switch label must match the localized text.
  await browser.waitUntil(async () => (text = await readRegion()).includes("中国"), {
    timeoutMsg: `Login region did not switch to the global region; current switch text: ${text}`,
  });
}

describe("Credentials container confirms recovery", () => {
  it("After the entire database is restored, the old pure attribution callback will be rejected, and the new process and attribution deduplication will still be valid.", async function () {
    this.timeout(30_000);
    const fixture = fileURLToPath(
      new URL("../../../../fixtures/credential-recovery/oauth-attribution.ts", import.meta.url),
    );
    const result = join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "oauth-attribution-recovery.json");
    await promisify(execFile)(process.execPath, ["--import", "tsx", fixture, result], {
      timeout: 25_000,
    });
    expect(JSON.parse(await readFile(result, "utf8")).results).toEqual(
      ["pixcode", "account-provider"].map((provider) => ({
        provider,
        staleAttributionRejected: true,
        emptyStorePreserved: true,
        freshAttributionPreserved: true,
        duplicateRejected: true,
      })),
    );
  });
  it("Queued conditional writes or deletes during recovery reject old generations, new requests maintain comparison semantics", async function () {
    this.timeout(30_000);
    const fixture = fileURLToPath(
      new URL("../../../../fixtures/credential-recovery/conditional-mutations.ts", import.meta.url),
    );
    const result = join(
      process.env.PIXCODE_E2E_ARTIFACT_DIR!,
      "conditional-credential-mutations.json",
    );
    await promisify(execFile)(process.execPath, ["--import", "tsx", fixture, result], {
      timeout: 25_000,
    });
    expect(JSON.parse(await readFile(result, "utf8")).results).toEqual([
      { method: "saveIfAbsent", staleRejected: true, newOperationsPreserved: true },
      { method: "deleteIfEquals", staleRejected: true, newOperationsPreserved: true },
    ]);
  });
  it("All network entrances and privilege escalation paths are refused recovery, and only the local desktop is retained.", async function () {
    this.timeout(30_000);
    const fixture = fileURLToPath(
      new URL("../../../../fixtures/credential-recovery/server-websocket.ts", import.meta.url),
    );
    const result = join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "server-credential-rpc-denied.json");
    await promisify(execFile)(process.execPath, ["--import", "tsx", fixture, result], {
      timeout: 25_000,
    });
    const rows = JSON.parse(await readFile(result, "utf8")).results;
    expect(rows.map((row: { publisher: string }) => row.publisher)).toEqual([
      "web-server-public",
      "web-server-authenticated",
      "source-server-core",
      "legacy-stdio",
      "local-desktop-policy",
      "attachment-desktop-continuous-remote",
      "attachment-desktop-continuous-source-settings",
      "attachment-desktop-continuous-unspecified",
      "attachment-web-remote-replayable-local",
    ]);
    for (const row of rows) {
      if (row.publisher === "local-desktop-policy") expect(row.recoveryPreserved).toBe(true);
      else {
        for (const boundary of row.direct ? [row.direct, row.selfIssuedCapability] : [row]) {
          expect(boundary.denied).toEqual({
            inspectStore: "feature_disabled",
            recoverStore: "feature_disabled",
          });
          expect(boundary.originalAndGenerationUnchanged).toBe(true);
          expect(boundary.ordinaryReadWritePreserved).toBe(true);
        }
        if (row.direct) {
          expect(row.missingAndForgedTicketDenied).toBe(true);
          expect(row.ticketReplayDenied).toBe(true);
        }
      }
    }
  });
  it("Cancel the retention of the original and do not overwrite the backup if it fails. The login can be restored after confirmation.", async () => {
    const openExternal = await browser.electron.mock("shell", "openExternal");
    await openExternal.mockResolvedValue(undefined);
    const file = getE2EAppDataPaths().credentialsFile;
    const original = await readFile(file);
    const backup = `${file}.corrupt-${createHash("sha256").update(original).digest("hex").slice(0, 24)}.bak`;
    await waitForTestIdByDom("credential-store-recovery", { timeout: 30000 });
    await browser.$("#loading").waitForExist({ reverse: true });
    await clickTestIdByDom("credential-store-recovery-open");
    await clickTestIdByDom("credential-store-recovery-cancel");
    expect(await readFile(file)).toEqual(original);
    await rm(backup, { force: true });
    await mkdir(backup);
    try {
      await clickTestIdByDom("credential-store-recovery-open");
      await clickTestIdByDom("credential-store-recovery-confirm");
      await waitForTestIdByDom("credential-store-recovery-error");
      expect(await readFile(file)).toEqual(original);
    } finally {
      await rm(backup, { recursive: true, force: true });
    }
    await clickTestIdByDom("credential-store-recovery-open");
    await clickTestIdByDom("credential-store-recovery-confirm");
    await waitForTestIdByDom("credential-store-recovery-reload");
    expect(await readFile(backup)).toEqual(original);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({});
    const generation = await readFile(`${file}.recovery-generation`, "utf8");
    expect(generation.length).toBeGreaterThan(0);
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "credential-recovered.png"),
    );
    await clickTestIdByDom("credential-store-recovery-reload");
    await waitForTestIdByDom("oauth-login-button", { timeout: 30000 });
    expect(await readFile(`${file}.recovery-generation`, "utf8")).toBe(generation);
    await selectGlobalLoginRegion();
    await clickTestIdByDom("oauth-login-button");
    // The main JWT is channel-agnostic; writing it proves that the restored empty repository can complete the OAuth login again.
    await browser.waitUntil(
      async () => Boolean(JSON.parse(await readFile(file, "utf8"))["pixcodejwttoken"]),
      {
        timeout: 15000,
        timeoutMsg: "Empty-store recovery did not re-run OAuth login and save credentials",
      },
    );
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "credential-recovery.json"),
      JSON.stringify({
        originalBytes: original.length,
        backupMatches: (await readFile(backup)).equals(original),
        recovered: true,
      }),
    );
  });
  it("If there is an incomplete backup, keep the old files and create a complete backup independently for recovery.", async () => {
    const file = getE2EAppDataPaths().credentialsFile;
    const raw = Buffer.from('{"unfinished":"backup-collision"');
    const prefix = `${file}.corrupt-${createHash("sha256").update(raw).digest("hex").slice(0, 24)}`;
    const originalBackup = `${prefix}.bak`;
    // Background reads also create backups; placing old backups before exposing damaged originals prevents the fixture from overwriting the backup being written.
    await writeFile(originalBackup, "partial-backup");
    await writeFile(file, raw);
    await browser.refresh();
    await waitForTestIdByDom("credential-store-recovery", { timeout: 30000 });
    await clickTestIdByDom("credential-store-recovery-open");
    await clickTestIdByDom("credential-store-recovery-confirm");
    await waitForTestIdByDom("credential-store-recovery-reload");
    expect(await readFile(originalBackup, "utf8")).toBe("partial-backup");
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({});
    const directory = dirname(file);
    const backupName = basename(prefix);
    const backups = (await readdir(directory)).filter(
      (name) =>
        name.startsWith(`${backupName}.`) && name.endsWith(".bak") && name !== `${backupName}.bak`,
    );
    expect(backups).toHaveLength(1);
    expect(await readFile(join(directory, backups[0]!))).toEqual(raw);
  });
  it("The old confirmation cannot clear the already valid library, and a single bad ciphertext will not enter the reconstruction entrance.", async () => {
    const file = getE2EAppDataPaths().credentialsFile;
    await writeFile(file, '{"unfinished":');
    await browser.refresh();
    await waitForTestIdByDom("credential-store-recovery", { timeout: 30000 });
    await clickTestIdByDom("credential-store-recovery-open");
    const valid = JSON.stringify({ "bot:fixture": "enc:v1:bad.bad.bad" });
    await writeFile(file, valid);
    const generation = await readFile(`${file}.recovery-generation`, "utf8");
    await clickTestIdByDom("credential-store-recovery-confirm");
    await waitForTestIdByDom("credential-store-recovery-reload");
    expect(await readFile(file, "utf8")).toBe(valid);
    expect(await readFile(`${file}.recovery-generation`, "utf8")).toBe(generation);
    await clickTestIdByDom("credential-store-recovery-reload");
    await waitForTestIdByDom("oauth-login-button", { timeout: 30000 });
    expect(await browser.$('[data-testid="credential-store-recovery"]').isExisting()).toBe(false);
  });
  it("Duplicate confirmation of two hosts cannot overwrite the credentials saved after recovery.", async () => {
    const file = getE2EAppDataPaths().credentialsFile;
    await writeFile(file, '{"unfinished":');
    await browser.refresh();
    await waitForTestIdByDom("credential-store-recovery", { timeout: 30000 });
    const main = await browser.getWindowHandle();
    const second = await openSubagentHostWindow();
    try {
      await waitForTestIdByDom("credential-store-recovery", { timeout: 30000 });
      await clickTestIdByDom("credential-store-recovery-open");
      await browser.switchToWindow(main);
      await clickTestIdByDom("credential-store-recovery-open");
      await clickTestIdByDom("credential-store-recovery-confirm");
      await waitForTestIdByDom("credential-store-recovery-reload");
      const saved = '{"bot:new":"new-credential"}';
      await writeFile(file, saved);
      const generation = await readFile(`${file}.recovery-generation`, "utf8");
      await browser.switchToWindow(second.handle);
      await clickTestIdByDom("credential-store-recovery-confirm");
      await waitForTestIdByDom("credential-store-recovery-reload");
      // The system secure storage will migrate synthetic plaintext to ciphertext; assert that old confirmations did not clear the library without comparing disk formats.
      expect(Object.keys(JSON.parse(await readFile(file, "utf8")))).toEqual(["bot:new"]);
      expect(await readE2ECredentialValue("bot:new")).toBe("new-credential");
      expect(await readFile(`${file}.recovery-generation`, "utf8")).toBe(generation);
    } finally {
      await browser.electron.execute(
        (electron, id) => electron.BrowserWindow.fromId(id)?.close(),
        second.windowId,
      );
      await browser.switchToWindow(main);
    }
  });
  it("After another Host is restored, the old OAuth response must not rewrite the credentials", async () => {
    const file = getE2EAppDataPaths().credentialsFile;
    const baseUrl = process.env.PIXCODE_E2E_OAUTH_RACE_URL!;
    await writeFile(file, "{}");
    await browser.refresh();
    await waitForTestIdByDom("oauth-login-button", { timeout: 30000 });
    await selectGlobalLoginRegion();
    await fetch(`${baseUrl}/__e2e/hold-poll`, { method: "POST" });
    await clickTestIdByDom("oauth-login-button");
    await waitForTestIdByDom("oauth-cancel");
    const main = await browser.getWindowHandle();
    await writeFile(file, '{"unfinished":');
    const second = await openSubagentHostWindow();
    try {
      await waitForTestIdByDom("credential-store-recovery", { timeout: 30000 });
      await clickTestIdByDom("credential-store-recovery-open");
      await clickTestIdByDom("credential-store-recovery-confirm");
      await waitForTestIdByDom("credential-store-recovery-reload");
      await fetch(`${baseUrl}/__e2e/enable-poll`, { method: "POST" });
      await browser.switchToWindow(main);
      await waitForTestIdByDom("oauth-error", { timeout: 15000 });
      expect(JSON.parse(await readFile(file, "utf8"))).toEqual({});
    } finally {
      await fetch(`${baseUrl}/__e2e/enable-poll`, { method: "POST" });
      await browser.electron.execute(
        (electron, id) => electron.BrowserWindow.fromId(id)?.close(),
        second.windowId,
      );
      await browser.switchToWindow(main);
    }
  });
  it("The recovery page and confirmation box are compatible with dual themes, Chinese and English, and narrow screens", async () => {
    const { credentialsFile, appDataDir } = getE2EAppDataPaths();
    const settingsFile = join(appDataDir, "setting.json");
    const settings = await readFile(settingsFile, "utf8");
    const credentials = await readFile(credentialsFile);
    try {
      await writeFile(credentialsFile, '{"unfinished":');
      for (const theme of ["pixcode-light", "pixcode-dark"]) {
        for (const locale of ["en-US", "zh-CN"]) {
          for (const width of [1280, 390]) {
            // Manually changing the file will not clear the browser's saved language preferences; use the same real switching portal as the settings page.
            await selectRecoveryLocale(locale);
            await browser.waitUntil(
              async () =>
                JSON.parse(await readFile(settingsFile, "utf8")).localePreference === locale,
            );
            await browser.execute((value) => localStorage.setItem("pixcode-theme", value), theme);
            await setRendererViewport(width, 844);
            await browser.refresh();
            await waitForTestIdByDom("credential-store-recovery", { timeout: 30000 });
            await browser.$("#loading").waitForExist({ reverse: true });
            expect(
              await browser.execute(
                (value) => document.documentElement.classList.contains(`theme-${value}`),
                theme,
              ),
            ).toBe(true);
            await clickTestIdByDom("credential-store-recovery-open");
            await browser.$('[role="alertdialog"]').waitForDisplayed();
            await waitForTestIdByDom("credential-store-recovery-confirm");
            const text = await browser.$('[role="alertdialog"]').getText();
            expect(text).toContain(locale === "zh-CN" ? "重新配置" : "reconfigure");
            expect(
              await browser.execute(
                () => document.documentElement.scrollWidth <= window.innerWidth,
              ),
            ).toBe(true);
            await browser.saveScreenshot(
              join(
                process.env.PIXCODE_E2E_ARTIFACT_DIR!,
                `recovery-${theme}-${locale}-${width}.png`,
              ),
            );
            await clickTestIdByDom("credential-store-recovery-cancel");
            expect(await readFile(credentialsFile)).toEqual(Buffer.from('{"unfinished":'));
          }
        }
      }
    } finally {
      await writeFile(settingsFile, settings);
      await writeFile(credentialsFile, credentials);
      await clearRendererViewport();
    }
  });
  it("Illegal UTF-8 and non-string records can be recovered; missing files and IO errors must not provide reconstruction entry", async () => {
    const file = getE2EAppDataPaths().credentialsFile;
    const original = await readFile(file);
    try {
      for (const content of [Buffer.from([0xff, 0xfe]), Buffer.from('{"key":42}')]) {
        await writeFile(file, content);
        await browser.refresh();
        await waitForTestIdByDom("credential-store-recovery", { timeout: 30000 });
        await clickTestIdByDom("credential-store-recovery-open");
        await clickTestIdByDom("credential-store-recovery-cancel");
        expect(await readFile(file)).toEqual(content);
      }
      await rm(file);
      await browser.refresh();
      await waitForTestIdByDom("oauth-login-button", { timeout: 30000 });
      expect(await browser.$('[data-testid="credential-store-recovery"]').isExisting()).toBe(false);
      await mkdir(file);
      const logDir = await browser.electron.execute(() => process.env.PIXCODE_E2E_RUNTIME_LOG_DIR!);
      const logs = join(logDir, new Date().toISOString().slice(0, 10) + ".log");
      const before = (await readFile(logs, "utf8").catch(() => "")).length;
      await browser.refresh();
      await browser.waitUntil(
        async () =>
          (await readFile(logs, "utf8")).slice(before).includes("credential.inspectStore FAIL"),
        { timeout: 10000, timeoutMsg: "IO failure did not go through the real Host read boundary" },
      );
      expect(await browser.$('[data-testid="credential-store-recovery-open"]').isExisting()).toBe(
        false,
      );
      if (process.platform !== "win32") {
        await rm(file, { recursive: true });
        await writeFile(file, original);
        await chmod(file, 0o000);
        const beforePermissionFailure = (await readFile(logs, "utf8")).length;
        await browser.refresh();
        await browser.waitUntil(
          async () =>
            (await readFile(logs, "utf8"))
              .slice(beforePermissionFailure)
              .includes("credential.inspectStore FAIL"),
          {
            timeout: 10000,
            timeoutMsg: "Permission failure did not go through the real Host read boundary",
          },
        );
        expect(await browser.$('[data-testid="credential-store-recovery-open"]').isExisting()).toBe(
          false,
        );
      }
    } finally {
      await chmod(file, 0o600).catch(() => undefined);
      await rm(file, { recursive: true, force: true });
      await writeFile(file, original);
    }
  });
});
