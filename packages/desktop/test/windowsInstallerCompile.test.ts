import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const desktopDir = resolve(import.meta.dirname, "..");
const builderDir = dirname(require.resolve("app-builder-lib/package.json"));

it("compiles real UAC calls when the plugin directory follows the custom include", async (context) => {
  // The mac compiler that comes with NSIS is x86_64; when Apple Silicon lacks Rosetta, it only skips the compilation tests that are not supported by this environment.
  if (process.platform === "darwin" && process.arch === "arm64") {
    try {
      await execFileAsync("/usr/bin/arch", ["-x86_64", "/usr/bin/true"]);
    } catch (error) {
      const stderr = (error as { stderr?: string }).stderr ?? "";
      if (stderr.includes("Bad CPU type in executable")) {
        context.skip("NSIS x86_64 compiler requires Rosetta on Apple Silicon");
        return;
      }
      throw error;
    }
  }
  // 26.17.0 Close NSIS download and path resolution to toolset resolver; old nsisUtil private export has been removed.
  // Tests must reuse official build entries to avoid masking compatibility issues with another set of compiler/include/plugin paths.
  const { getMakeNsisPath, getNsisPluginsPath } = require(
    resolve(builderDir, "out/toolsets/windows.js"),
  );
  const [makeNsis, pluginsDir] = await Promise.all([
    getMakeNsisPath(undefined),
    getNsisPluginsPath(undefined),
  ]);
  const nsisDir = makeNsis.env?.NSISDIR;
  if (!nsisDir) {
    throw new Error("electron-builder NSIS toolset is missing NSISDIR");
  }
  const compiler = makeNsis.path;
  const temp = await mkdtemp(join(tmpdir(), "pixcode-nsis-compile-"));
  try {
    for (const uninstaller of [false, true]) {
      const output = join(temp, uninstaller ? "uninstaller.exe" : "installer.exe");
      // Only compile but not execute: the payload reuses the current file, and all platforms can verify the real NSIS plug-in parsing.
      const args = [
        "-V2",
        "-INPUTCHARSET",
        "UTF8",
        ...(uninstaller ? ["-WX", "-DBUILD_UNINSTALLER"] : []),
        `-DNSIS_INCLUDE_DIR=${join(nsisDir, "Include")}`,
        `-DELECTRON_BUILDER_NSIS_INCLUDE_DIR=${join(builderDir, "templates/nsis/include")}`,
        `-DNSIS_PLUGIN_DIR=${join(pluginsDir, "x86-unicode")}`,
        `-DPIXCODE_INSTALLER_NSH=${join(desktopDir, "build/installer.nsh")}`,
        `-DPIXCODE_INSTALLER_PROCESS_HELPER=${import.meta.filename}`,
        `-DFIXTURE_EXE=${import.meta.filename}`,
        `-DOUTPUT_FILE=${output}`,
        `-DDEFAULT_LOG_PATH=${join(temp, "default.log")}`,
        `-DELEVATED_LOG_PATH=${join(temp, "elevated.log")}`,
        join(desktopDir, "test/fixtures/installer-nsh-smoke.nsi"),
      ];
      const result = await execFileAsync(compiler, args, {
        env: { ...process.env, ...makeNsis.env },
      });
      expect(`${result.stdout}${result.stderr}`).not.toContain("warning 6000");
      expect((await stat(output)).size).toBeGreaterThan(0);
    }
    // Restoring fixtures must reference the new macro to avoid NSIS masking syntax or variable errors by pruning unreferenced functions.
    for (const failureMode of [undefined, "BACKUP_FAILURE", "RESTORE_FAILURE"]) {
      const recoveryOutput = join(temp, `recovery-${failureMode ?? "normal"}.exe`);
      await execFileAsync(
        compiler,
        [
          "-V2",
          "-INPUTCHARSET",
          "UTF8",
          `-DNSIS_INCLUDE_DIR=${join(nsisDir, "Include")}`,
          `-DELECTRON_BUILDER_NSIS_INCLUDE_DIR=${join(builderDir, "templates/nsis/include")}`,
          `-DNSIS_PLUGIN_DIR=${join(pluginsDir, "x86-unicode")}`,
          `-DPIXCODE_INSTALLER_NSH=${join(desktopDir, "build/installer.nsh")}`,
          `-DPIXCODE_INSTALLER_PROCESS_HELPER=${import.meta.filename}`,
          `-DFIXTURE_EXE=${import.meta.filename}`,
          `-DOUTPUT_FILE=${recoveryOutput}`,
          "-DRECOVERY_TEST",
          ...(failureMode ? [`-D${failureMode}`] : []),
          `-DOLD_CLEANUP_EXE=${join(temp, "uninstaller.exe")}`,
          join(desktopDir, "test/fixtures/installer-preserve-files.nsi"),
        ],
        { env: { ...process.env, ...makeNsis.env } },
      );
      expect((await stat(recoveryOutput)).size).toBeGreaterThan(0);
    }

    // CR-01 regression: Ordinary NSIS does not have APP_DIR_*; when the test-specific define is not passed, it must be available from afterPack
    // The generated define file parsing helper according to the architecture will explicitly fail when missing instead of silently printing the installation package without closure.
    const generatedDir = join(desktopDir, "build", "generated");
    const generatedDefine = join(generatedDir, "pixcode-process-helper-x64.nsh");
    const officialDefineArgs = [
      "-V2",
      "-INPUTCHARSET",
      "UTF8",
      `-DNSIS_INCLUDE_DIR=${join(nsisDir, "Include")}`,
      `-DELECTRON_BUILDER_NSIS_INCLUDE_DIR=${join(builderDir, "templates/nsis/include")}`,
      `-DNSIS_PLUGIN_DIR=${join(pluginsDir, "x86-unicode")}`,
      `-DPIXCODE_INSTALLER_NSH=${join(desktopDir, "build/installer.nsh")}`,
      `-DFIXTURE_EXE=${import.meta.filename}`,
      `-DOUTPUT_FILE=${join(temp, "official-define.exe")}`,
      "-DRECOVERY_TEST",
      `-DOLD_CLEANUP_EXE=${join(temp, "uninstaller.exe")}`,
      join(desktopDir, "test/fixtures/installer-preserve-files.nsi"),
    ];
    await mkdir(generatedDir, { recursive: true });
    await writeFile(
      generatedDefine,
      `!define PIXCODE_INSTALLER_PROCESS_HELPER "${import.meta.filename.replaceAll("$", "$$")}"\n`,
      "utf8",
    );
    try {
      const official = await execFileAsync(compiler, officialDefineArgs, {
        env: { ...process.env, ...makeNsis.env },
      });
      expect(`${official.stdout}${official.stderr}`).not.toContain("warning 6000");
      expect((await stat(join(temp, "official-define.exe"))).size).toBeGreaterThan(0);
      // An explicit !error must be hit when a generated file is missing, rather than falling back to the APP_64 archive macro.
      await rm(generatedDefine, { force: true });
      await expect(
        execFileAsync(compiler, officialDefineArgs, {
          env: { ...process.env, ...makeNsis.env },
        }),
      ).rejects.toThrow(/PIXCODE_INSTALLER_PROCESS_HELPER or generated define/);
    } finally {
      await rm(generatedDir, { recursive: true, force: true });
    }
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}, 120_000);
