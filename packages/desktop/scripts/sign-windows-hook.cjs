const { open } = require("node:fs/promises");
const { resolve } = require("node:path");

const signScriptPath = resolve(__dirname, "../../../scripts/sign-windows.ps1");

async function isWindowsPortableExecutable(filePath) {
  // Reason for repair: The pnpm collector of electron-builder 26.17 presses the lockfile image to turn sharp on all platforms
  // optionalDependencies (darwin/linux variant, Mach-O/ELF format) are also typed into app.asar.unpacked,
  // When the signApp phase traverses the unpacked directory, it will send them to Windows signing; vsigntool/DigiCert token
  // After processing non-PE input, it will enter a bad state, and all subsequent signatures in the same job will chain report 0x8010006a.
  // (2026-10-26 CI Live: The first cluster of pure win32 PE signatures are all green, and the second cluster is all rejected).
  // Windows Authenticode is only meaningful for PE and is only skipped when the magic number is successfully read and confirmed to be non-MZ;
  // Open/read failures must be thrown up (review CR-01: read failures being silently treated as non-PE will make
  // If the real PE misses the signature and the construction does not fail, the signature chain must be fail-closed).
  let fileHandle;
  try {
    fileHandle = await open(filePath, "r");
    const magic = Buffer.alloc(2);
    const { bytesRead } = await fileHandle.read(magic, 0, 2, 0);
    if (bytesRead < 2) {
      return false;
    }
    return magic[0] === 0x4d && magic[1] === 0x5a;
  } finally {
    if (fileHandle !== undefined) {
      await fileHandle.close();
    }
  }
}

async function sign(configuration) {
  if (configuration.isNest) {
    // Bugfix: electron-builder will call Windows signer multiple times according to sha1/sha256.
    // However, the vsigntool package itself will complete the complete signing process, and repeated signing will only increase uncertainty.
    // Nested signatures are skipped here, and the first round of calls shall prevail to avoid repeated processing of the same file.
    return;
  }

  if ((await isWindowsPortableExecutable(configuration.path)) === false) {
    console.log(`[sign-windows-hook] skip non-PE file: ${configuration.path}`);
    return;
  }

  // At the call point require: Deconstruction during module loading will solidify the original reference to spawnSync and cannot be replaced by the test.
  const { spawnSync } = require("node:child_process");
  const result = spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      signScriptPath,
      "-FilePath",
      configuration.path,
    ],
    {
      stdio: "inherit",
      env: process.env,
    },
  );

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(
      `[sign-windows-hook] vsigntool failed for ${configuration.path} with code ${result.status ?? "unknown"}`,
    );
  }
}

module.exports = sign;
module.exports.sign = sign;
module.exports.isWindowsPortableExecutable = isWindowsPortableExecutable;
