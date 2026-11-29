import { keyringPlatformPackage } from "../../../scripts/stage-credential-keyring.mjs";
const SUPPORTED_DESKTOP_PLATFORM_KEYS = [
  "darwin-arm64",
  "darwin-x64",
  "linux-arm64",
  "linux-x64",
  "win32-arm64",
  "win32-x64",
];

// sharp distributes full-platform binary variants via optionalDependencies. electron-builder 26.17
// The pnpm collector collects packets according to the lockfile full platform map, and will collect darwin/linux/win32 variants of different architectures (Mach-O/ELF,
// About 110MB uncompressed) are all brought into app.asar: not only to expand the installation package, but also to be sent to Windows signature by signApp
// Trigger 0x8010006a chain failure (2026-10-26 CI live, signature hook has been skipped according to PE magic number).
// Each target platform keeps only the set of variants that are actually parsed at runtime.
const SHARP_VARIANT_PACKAGES = [
  "sharp-win32-x64",
  "sharp-win32-arm64",
  "sharp-darwin-x64",
  "sharp-darwin-arm64",
  "sharp-libvips-darwin-x64",
  "sharp-libvips-darwin-arm64",
  "sharp-linux-x64",
  "sharp-linux-arm64",
  "sharp-libvips-linux-x64",
  "sharp-libvips-linux-arm64",
  "sharp-linuxmusl-x64",
  "sharp-linuxmusl-arm64",
  "sharp-libvips-linuxmusl-x64",
  "sharp-libvips-linuxmusl-arm64",
];

const SHARP_VARIANTS_BY_PLATFORM = {
  "win32-x64": ["sharp-win32-x64"],
  "win32-arm64": ["sharp-win32-arm64"],
  "darwin-x64": ["sharp-darwin-x64", "sharp-libvips-darwin-x64"],
  "darwin-arm64": ["sharp-darwin-arm64", "sharp-libvips-darwin-arm64"],
  "linux-x64": ["sharp-linux-x64", "sharp-libvips-linux-x64"],
  "linux-arm64": ["sharp-linux-arm64", "sharp-libvips-linux-arm64"],
};

function assertSupportedTargetPlatformKey(targetPlatformKey) {
  if (!SUPPORTED_DESKTOP_PLATFORM_KEYS.includes(targetPlatformKey)) {
    throw new Error(`Unsupported desktop target platform: ${targetPlatformKey}`);
  }
}

export function createDesktopNativePackagePrunePatterns(targetPlatformKey) {
  assertSupportedTargetPlatformKey(targetPlatformKey);

  const keyringVariants = [
    "darwin-arm64",
    "darwin-x64",
    "win32-arm64",
    "win32-x64",
    "linux-arm64",
    "linux-x64",
  ].map(keyringPlatformPackage);
  keyringVariants.push(
    "@napi-rs/keyring-linux-arm64-musl",
    "@napi-rs/keyring-linux-x64-musl",
    "@napi-rs/keyring-win32-ia32-msvc",
    "@napi-rs/keyring-freebsd-x64",
    "@napi-rs/keyring-linux-riscv64-gnu",
    "@napi-rs/keyring-linux-arm-gnueabihf",
  );
  return [
    ...keyringVariants
      .filter((name) => name !== keyringPlatformPackage(targetPlatformKey))
      .map((name) => `!node_modules/${name}/**`),
    // PDF preview has been built into the renderer by Vite, the Canvas optional dependency of pdfjs-dist
    // Only serves Node rendering; the 8 sets of Canvas native installed by pnpm cross-platform should not be brought into the desktop installation package.
    "!node_modules/@napi-rs/canvas/**",
    "!node_modules/@napi-rs/canvas-*/**",
    // Linux prebuilds are copied into node-pty in beforePack; the source platform package itself is not part of the desktop runtime.
    "!node_modules/@lydell/node-pty-*/**",
    // The desktop runtime uses the target prebuild uniformly, and it is prohibited to bring the installation machine on-site compilation or ABI bin cache into the cross-platform package.
    "!node_modules/node-pty/build/**",
    "!node_modules/node-pty/bin/**",
    ...SUPPORTED_DESKTOP_PLATFORM_KEYS.filter((key) => key !== targetPlatformKey).map(
      (key) => `!node_modules/node-pty/prebuilds/${key}/**`,
    ),
    // Crop @img/sharp variants for non-target platforms; target platform variants are confirmed by the violation check below.
    ...SHARP_VARIANT_PACKAGES.filter(
      (name) => !SHARP_VARIANTS_BY_PLATFORM[targetPlatformKey].includes(name),
    ).map((name) => `!node_modules/@img/${name}/**`),
  ];
}

function normalizeAsarPath(path) {
  const normalized = path.trim().replaceAll("\\", "/");
  return normalized.startsWith("/") ? normalized : `/${normalized}`;
}

export function parseAsarListWithPackState(output) {
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^(pack|unpack)\s*:\s*(.+)$/.exec(line);
      if (!match) {
        throw new Error(`Unable to parse asar pack state: ${line}`);
      }
      return { packState: match[1], path: normalizeAsarPath(match[2]) };
    });
}

function isNativeRuntimeFile(path, targetPlatformKey) {
  if (/\.(?:node|dll|dylib|exe)$/i.test(path)) return true;
  return path === `/node_modules/node-pty/prebuilds/${targetPlatformKey}/spawn-helper`;
}

export function findDesktopNativePackageViolations(entries, targetPlatformKey) {
  assertSupportedTargetPlatformKey(targetPlatformKey);
  const violations = [];

  for (const entry of entries) {
    const { packState, path } = entry;

    if (
      path === "/node_modules/@napi-rs/canvas" ||
      path.startsWith("/node_modules/@napi-rs/canvas/") ||
      path.startsWith("/node_modules/@napi-rs/canvas-")
    ) {
      violations.push(
        `Canvas native: ${path} should not be packaged unless the renderer is required`,
      );
      continue;
    }

    const keyringMatch = /^\/node_modules\/(@napi-rs\/keyring-[a-z0-9-]+)(?:\/|$)/.exec(path);
    if (keyringMatch && keyringMatch[1] !== keyringPlatformPackage(targetPlatformKey)) {
      violations.push(`keyring contains non-target platform variants: ${keyringMatch[1]}`);
      continue;
    }

    // @img/sharp variants for non-target platforms must fail-closed here when clipping rules slip through or collector behavior falls back.
    const sharpVariantMatch = /^\/node_modules\/@img\/(sharp-[a-z0-9-]+)(?:\/|$)/.exec(path);
    if (
      sharpVariantMatch &&
      !SHARP_VARIANTS_BY_PLATFORM[targetPlatformKey].includes(sharpVariantMatch[1])
    ) {
      violations.push(
        `sharp contains non-target platform variants: ${sharpVariantMatch[1]} ${path}`,
      );
      continue;
    }

    if (path.startsWith("/node_modules/@lydell/node-pty-")) {
      violations.push(
        `Platform source packages used only for prebuild preparation should not be packaged: ${path}`,
      );
      continue;
    }

    if (
      path.startsWith("/node_modules/node-pty/build/") ||
      path.startsWith("/node_modules/node-pty/bin/")
    ) {
      violations.push(`Installer-generated node-pty artifacts should not be packaged: ${path}`);
      continue;
    }

    const nodePtyPrebuildMatch = /^\/node_modules\/node-pty\/prebuilds\/([^/]+)/.exec(path);
    if (nodePtyPrebuildMatch && nodePtyPrebuildMatch[1] !== targetPlatformKey) {
      violations.push(`node-pty contains non-target platform prebuild: ${path}`);
      continue;
    }

    if (isNativeRuntimeFile(path, targetPlatformKey) && packState !== "unpack") {
      violations.push(`The native file remains as packed payload in app.asar: ${path}`);
    }
  }

  return violations;
}
