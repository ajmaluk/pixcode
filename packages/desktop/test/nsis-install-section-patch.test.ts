import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  PATCH_MARKER,
  patchNsisInstallUtilSource,
  patchNsisInstallSectionFile,
  patchNsisInstallSectionSource,
  restoreNsisInstallSectionFileSync,
} from "../scripts/patch-nsis-install-section.mjs";

function createInstallSectionFixture(eol = "\r\n") {
  return [
    "InitPluginsDir",
    "",
    "${IfNot} ${Silent}",
    "  SetDetailsPrint none",
    "${endif}",
    "",
    "!insertmacro uninstallOldVersion SHELL_CONTEXT",
    "!insertmacro handleUninstallResult SHELL_CONTEXT",
    "",
    '${if} $installMode == "all"',
    "  !insertmacro uninstallOldVersion HKEY_CURRENT_USER",
    "  !insertmacro handleUninstallResult HKEY_CURRENT_USER",
    "${endIf}",
    "",
    "SetOutPath $INSTDIR",
    "",
    "!insertmacro installApplicationFiles",
    "!insertmacro registryAddInstallInfo",
    "!insertmacro addStartMenuLink $keepShortcuts",
    "!insertmacro addDesktopLink $keepShortcuts",
  ].join(eol);
}

describe("NSIS installSection template patch", () => {
  it("The current real template can be accessed, file-level repeated calls are idempotent and the original bytes can be restored", async () => {
    const require = createRequire(import.meta.url);
    const source = await readFile(
      join(
        dirname(require.resolve("app-builder-lib/package.json")),
        "templates/nsis/installSection.nsh",
      ),
      "utf8",
    );
    const root = await mkdtemp(join(tmpdir(), "pixcode-nsis-template-"));
    const path = join(root, "installSection.nsh");
    try {
      // Only modified isolated copies do not pollute development dependencies; real template anchor changes cannot be masked by handwritten fixtures.
      await writeFile(path, source);
      const first = await patchNsisInstallSectionFile(path);
      expect(first.changed).toBe(true);
      expect(first.originalSource).toBe(source);
      const patched = await readFile(path, "utf8");
      const sequence = [
        "!insertmacro customInstallSectionStarted",
        "!insertmacro customInstallCleanupStarted",
        "!insertmacro uninstallOldVersion SHELL_CONTEXT",
        "!insertmacro uninstallOldVersion HKEY_CURRENT_USER",
        "!insertmacro customInstallCleanupCompleted",
        "!insertmacro customInstallExtractStarted",
        "!insertmacro installApplicationFiles",
        "!insertmacro customInstallExtractCompleted",
        "!insertmacro customInstallShortcutsStarted",
        "!insertmacro addStartMenuLink",
        "!insertmacro customInstallShortcutsCompleted",
      ].map((marker) => patched.indexOf(marker));
      expect(
        sequence.every((index, offset) => index >= 0 && (!offset || index > sequence[offset - 1]!)),
      ).toBe(true);
      expect(await patchNsisInstallSectionFile(path)).toEqual({
        changed: false,
        originalSource: null,
      });
      restoreNsisInstallSectionFileSync({ filePath: path, originalSource: first.originalSource });
      expect(await readFile(path, "utf8")).toBe(source);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it("opens file details and inserts the install phases without changing CRLF", () => {
    const source = createInstallSectionFixture();
    const patched = patchNsisInstallSectionSource(source);

    expect(patched).toContain(PATCH_MARKER.replaceAll("\n", "\r\n"));
    expect(patched).toContain("  SetDetailsPrint listonly\r\n");
    expect(patched).toContain("!insertmacro customInstallExtractStarted\r\n");
    expect(patched).toContain("!insertmacro customInstallExtractCompleted\r\n");
    expect(patched).toContain("!insertmacro customInstallShortcutsStarted\r\n");
    expect(patched).toContain("!insertmacro customInstallShortcutsCompleted\r\n");
    expect(patched).not.toContain("SetDetailsPrint none");
    expect(patchNsisInstallSectionSource(patched)).toBe(patched);
  });

  it("Template structure changes should fail immediately instead of silently generating an installer that lacks diagnostics", () => {
    expect(() => patchNsisInstallSectionSource("InitPluginsDir\n")).toThrow(
      "electron-builder installSection.nsh is missing expected anchor",
    );
  });
});

describe("NSIS old uninstaller cleanup protection", () => {
  it("patches the real uninstaller before destructive cleanup and removes the false running-app prompt", async () => {
    const require = createRequire(import.meta.url);
    const source = await readFile(
      join(
        dirname(require.resolve("app-builder-lib/package.json")),
        "templates/nsis/include/installUtil.nsh",
      ),
      "utf8",
    );
    const patched = patchNsisInstallUtilSource(source);
    expect(patched.indexOf("!insertmacro customOldUninstallPrepare")).toBeLessThan(
      patched.indexOf("UninstallLoop:"),
    );
    expect(patched).toContain(
      "!ifmacrodef customOldUninstallPrepare\n  !insertmacro customOldUninstallPrepare\n!endif",
    );
    expect(patched).not.toContain("PixCodeStopPreviousInstallProcesses");
    expect(patched.indexOf("!insertmacro customOldUninstallRetryFailed")).toBeGreaterThan(
      patched.indexOf("UninstallLoop:"),
    );
    expect(patched).toContain("!else\n      MessageBox MB_RETRYCANCEL");
    expect(patchNsisInstallUtilSource(patched)).toBe(patched);
    expect(patchNsisInstallUtilSource(source.replaceAll("\n", "\r\n"))).toContain(
      "customOldUninstallPrepare\r\n",
    );
    expect(() => patchNsisInstallUtilSource("unknown template")).toThrow(
      "is missing expected anchor",
    );
  });
});
