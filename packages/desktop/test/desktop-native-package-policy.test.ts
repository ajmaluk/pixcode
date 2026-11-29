import { describe, expect, it } from "vitest";
import {
  createDesktopNativePackagePrunePatterns,
  findDesktopNativePackageViolations,
  parseAsarListWithPackState,
} from "../scripts/desktop-native-package-policy.mjs";

describe("desktop native package policy", () => {
  it("Canvas, node-pty installer products and all non-target platform prebuilds should be cut", () => {
    const patterns = createDesktopNativePackagePrunePatterns("darwin-arm64");

    expect(patterns).toContain("!node_modules/@napi-rs/canvas/**");
    expect(patterns).toContain("!node_modules/@napi-rs/canvas-*/**");
    expect(patterns).toContain("!node_modules/@lydell/node-pty-*/**");
    expect(patterns).toContain("!node_modules/node-pty/build/**");
    expect(patterns).toContain("!node_modules/node-pty/bin/**");
    expect(patterns).toContain("!node_modules/node-pty/prebuilds/darwin-x64/**");
    expect(patterns).toContain("!node_modules/node-pty/prebuilds/win32-arm64/**");
    expect(patterns).not.toContain("!node_modules/node-pty/prebuilds/darwin-arm64/**");
  });

  it("Should only accept native resources that contain the target platform and are properly unpacked", () => {
    const entries = parseAsarListWithPackState(
      [
        "unpack : /node_modules/node-pty/prebuilds/darwin-arm64/pty.node",
        "unpack : /node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper",
        "pack   : /node_modules/node-pty/package.json",
      ].join("\n"),
    );

    expect(findDesktopNativePackageViolations(entries, "darwin-arm64")).toEqual([]);
  });

  it("Cross-platform packages, installer products and native asar payloads should also be rejected", () => {
    const entries = parseAsarListWithPackState(
      [
        "pack   : \\node_modules\\@napi-rs\\canvas-win32-x64-msvc\\skia.node",
        "unpack : /node_modules/@lydell/node-pty-linux-x64/prebuilds/linux-x64/pty.node",
        "unpack : /node_modules/node-pty/build/Release/pty.node",
        "unpack : /node_modules/node-pty/prebuilds/win32-x64/pty.node",
        "pack   : /node_modules/node-pty/prebuilds/darwin-arm64/pty.node",
      ].join("\n"),
    );

    expect(findDesktopNativePackageViolations(entries, "darwin-arm64")).toEqual([
      expect.stringContaining("Canvas native"),
      expect.stringContaining("Platform source packages"),
      expect.stringContaining("Installer-generated"),
      expect.stringContaining("non-target platform"),
      expect.stringContaining("packed payload"),
    ]);
  });

  it.each([
    ["win32-x64", ["sharp-win32-x64"]],
    ["win32-arm64", ["sharp-win32-arm64"]],
    ["darwin-arm64", ["sharp-darwin-arm64", "sharp-libvips-darwin-arm64"]],
    ["linux-x64", ["sharp-linux-x64", "sharp-libvips-linux-x64"]],
  ])(
    "Only the @img/sharp variant of the target platform should be retained (%s)",
    (targetPlatformKey, keepVariants) => {
      const patterns = createDesktopNativePackagePrunePatterns(targetPlatformKey);

      for (const keep of keepVariants) {
        expect(patterns).not.toContain(`!node_modules/@img/${keep}/**`);
      }
      // All other known full-platform variants must be cut (including cross-OS and same-OS and different-architecture).
      expect(patterns).toContain("!node_modules/@img/sharp-darwin-x64/**");
      expect(patterns).toContain("!node_modules/@img/sharp-linuxmusl-arm64/**");
      expect(patterns).toContain("!node_modules/@img/sharp-libvips-darwin-x64/**");
      // Regression: The libvips-linux/linuxmusl family has leaked out of the list, and local packaging was intercepted once due to violation checks.
      expect(patterns).toContain("!node_modules/@img/sharp-libvips-linuxmusl-x64/**");
      expect(patterns).toContain("!node_modules/@img/sharp-libvips-linux-arm64/**");
      if (targetPlatformKey !== "win32-arm64") {
        expect(patterns).toContain("!node_modules/@img/sharp-win32-arm64/**");
      }
      if (targetPlatformKey !== "win32-x64") {
        expect(patterns).toContain("!node_modules/@img/sharp-win32-x64/**");
      }
    },
  );

  it("Non-target platform sharp variants mixed into packages should be considered a violation", () => {
    const entries = parseAsarListWithPackState(
      [
        "unpack : /node_modules/@img/sharp-win32-x64/lib/sharp-win32-x64.node",
        "unpack : /node_modules/@img/sharp-libvips-darwin-arm64/lib/libvips.42.dylib",
        "unpack : /node_modules/@img/sharp-linux-x64/lib/libvips.so.42",
      ].join("\n"),
    );

    expect(findDesktopNativePackageViolations(entries, "win32-x64")).toEqual([
      expect.stringContaining("sharp-libvips-darwin-arm64"),
      expect.stringContaining("sharp-linux-x64"),
    ]);
  });

  it("The sharp variant of the target platform is not a violation and must be unpacked", () => {
    const entries = parseAsarListWithPackState(
      [
        "unpack : /node_modules/@img/sharp-win32-x64/lib/sharp-win32-x64.node",
        "unpack : /node_modules/@img/sharp-win32-x64/lib/libvips-42.dll",
        "pack   : /node_modules/@img/sharp-win32-x64/package.json",
      ].join("\n"),
    );

    expect(findDesktopNativePackageViolations(entries, "win32-x64")).toEqual([]);
  });
});

it("keyring keeps the target native package and prunes other variants", () => {
  const patterns = createDesktopNativePackagePrunePatterns("linux-arm64");
  expect(patterns).toContain("!node_modules/@napi-rs/keyring-win32-x64-msvc/**");
  expect(patterns).not.toContain("!node_modules/@napi-rs/keyring-linux-arm64-gnu/**");
  expect(
    findDesktopNativePackageViolations(
      [
        {
          packState: "unpack",
          path: "/node_modules/@napi-rs/keyring-win32-x64-msvc/keyring.win32-x64-msvc.node",
        },
      ],
      "linux-arm64",
    ),
  ).toEqual([expect.stringContaining("keyring")]);
});
