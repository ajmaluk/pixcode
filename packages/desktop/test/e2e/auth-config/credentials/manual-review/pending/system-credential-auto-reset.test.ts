import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { TID_LOGIN_TRIGGER } from "@pixcode/shared/test-ids";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";

// Specification: docs/plans/2026-10-29-system-credential-storage.md "Binded directory: automatic reset".
const KEY = "bot:e2e:auto-reset";
const OLD_VALUE = "E2E_AUTO_RESET_OLD_SYNTHETIC_VALUE";
const NEW_VALUE = "E2E_AUTO_RESET_NEW_SYNTHETIC_VALUE";
const SERVICE = "PixCode Credential Encryption";
const SHELL_SELECTOR = `[data-testid="${TID_LOGIN_TRIGGER}"], [data-testid="onboarding-page"], [data-testid="oauth-login-button"]`;

type HostResult = { ok: true; value: string | null } | { ok: false; message: string };

// Call the credential service via the real Renderer → Host → Credential Bridge → Main; failure is returned with a structured result for easy assertion.
async function callHost(method: "load" | "save", args: string[]): Promise<HostResult> {
  return browser.execute(
    async (selector, name, params) => {
      const element = document.querySelector(selector)!;
      let fiber = (element as any)[
        Object.keys(element).find((key) => key.startsWith("__reactFiber"))!
      ];
      while (fiber) {
        const context = fiber.memoizedProps?.value;
        const services = context?.credentialService ? context : fiber.memoizedProps?.services;
        if (services?.credentialService) {
          try {
            const value = await services.credentialService[name](...params);
            return { ok: true as const, value: value ?? null };
          } catch (error) {
            return { ok: false as const, message: String((error as Error)?.message ?? error) };
          }
        }
        fiber = fiber.return;
      }
      throw new Error("Credential service not found");
    },
    SHELL_SELECTOR,
    method,
    args,
  );
}

async function waitForShell() {
  await browser.waitUntil(
    async () =>
      browser.execute((selector) => Boolean(document.querySelector(selector)), SHELL_SELECTOR),
    { timeout: 60000 },
  );
}

async function resetBackups(file: string) {
  const prefix = `${basename(file)}.key-unavailable-`;
  return (await readdir(dirname(file))).filter((name) => name.startsWith(prefix));
}

describe("System credential storage automatic reset", () => {
  it("resets a store whose OS key entry was lost, then saves and restores a new login", async function () {
    // Deleting system entries relies on the macOS security tool; for Windows/Linux native behavior, see the unverified entry in the spec.
    if (process.platform !== "darwin") this.skip();
    this.timeout(180000);
    const paths = getE2EAppDataPaths();
    const file = paths.credentialsFile;
    const account = createHash("sha256").update(file).digest("hex");
    const keychainLink = join(paths.homeDir, "Library", "Keychains");
    const sourceFile = join(dirname(file), "credential-source");
    // Native entries are created by Main; deletion of the test runner's SDK returns an owner-edit error.
    // The system tool deletes the account exactly according to this use case and does not read or export the key.
    const deleteEntry = () =>
      promisify(execFile)("/usr/bin/security", [
        "delete-generic-password",
        "-s",
        SERVICE,
        "-a",
        account,
      ]).catch((error: { code?: number }) => {
        if (error.code !== 44) throw error;
      });
    // Real system library special project: Managed keys must not be injected, otherwise the source will always be env and the system library cannot be reached.
    expect(
      await browser.electron.execute(() => Boolean(process.env.PIXCODE_CREDENTIAL_SECRET)),
    ).toBe(false);
    try {
      await waitForShell();
      // 1. Create a credential database bound to the OS: the synthetic plaintext is migrated to the OS ciphertext by Host entrusting Main.
      const existing = JSON.parse(await readFile(file, "utf8"));
      await writeFile(file, JSON.stringify({ ...existing, [KEY]: OLD_VALUE }));
      expect(await callHost("load", [KEY])).toEqual({ ok: true, value: OLD_VALUE });
      const bound = await readFile(file);
      expect(JSON.parse(bound.toString("utf8"))[KEY]).toMatch(/^enc:v2:os:/);
      expect(await readFile(sourceFile, "utf8")).toBe("os\n");

      // 2. System entries are lost (such as resetting the login keychain), and then cold start: Main loading key is missing.
      await deleteEntry();
      await reloadElectronSessionPreservingBrowserProfile(browser);
      await waitForShell();

      // 3. The first credential reading causes Main to load the key and get missing: this request fails, and Main is automatically reset in the background.
      // Credentials are not read during the startup phase of the isolated environment (the runtime log only has inspectStore), the first read must be triggered by a use case.
      const first = await callHost("load", [KEY]);
      expect(first.ok).toBe(false);
      // After reset: Backup retains the old library byte by byte, writes the empty library, and unbinds the source.
      await browser.waitUntil(async () => (await resetBackups(file)).length === 1, {
        timeout: 30000,
        timeoutMsg: "automatic credential reset did not produce a backup",
      });
      const [backup] = await resetBackups(file);
      expect((await readFile(join(dirname(file), backup!))).equals(bound)).toBe(true);
      await browser.waitUntil(
        async () => JSON.stringify(JSON.parse(await readFile(file, "utf8"))) === "{}",
        { timeout: 30000, timeoutMsg: "credential store was not cleared after the reset" },
      );
      await expect(readFile(sourceFile, "utf8")).rejects.toHaveProperty("code", "ENOENT");

      // 4. Re-save without reboot: system libraries are available, system keys are rebuilt and os is re-pinned.
      expect(await callHost("load", [KEY])).toEqual({ ok: true, value: null });
      expect(await callHost("save", [KEY, NEW_VALUE])).toEqual({ ok: true, value: null });
      expect(JSON.parse(await readFile(file, "utf8"))[KEY]).toMatch(/^enc:v2:os:/);
      expect(await readFile(sourceFile, "utf8")).toBe("os\n");

      // 5. Read back the new value after a cold start and will not clear it again.
      await reloadElectronSessionPreservingBrowserProfile(browser);
      await waitForShell();
      expect(await callHost("load", [KEY])).toEqual({ ok: true, value: NEW_VALUE });
      expect(await resetBackups(file)).toHaveLength(1);
    } finally {
      await clearAppData();
      await deleteEntry();
      await rm(keychainLink, { force: true });
    }
  });
});
