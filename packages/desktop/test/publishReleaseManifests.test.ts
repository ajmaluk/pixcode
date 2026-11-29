import { describe, expect, it } from "vitest";

const { resolveArtifactPlatform } = await import("../../../scripts/publish-release.mjs");

describe("release artefact platform resolution", () => {
  it("normalizes the per-target architecture aliases electron-builder emits", () => {
    // AppImage and rpm use x86_64/aarch64; deb uses amd64; NSIS/macOS use x64/arm64.
    expect(resolveArtifactPlatform("PixCode-1.0.0-linux-x86_64.AppImage", "1.0.0")).toBe(
      "linux-x64",
    );
    expect(resolveArtifactPlatform("PixCode-1.0.0-linux-x86_64.rpm", "1.0.0")).toBe("linux-x64");
    expect(resolveArtifactPlatform("PixCode-1.0.0-linux-amd64.deb", "1.0.0")).toBe("linux-x64");
    expect(resolveArtifactPlatform("PixCode-1.0.0-linux-x64.pkg.tar.zst", "1.0.0")).toBe(
      "linux-x64",
    );
    expect(resolveArtifactPlatform("PixCode-1.0.0-linux-aarch64.rpm", "1.0.0")).toBe("linux-arm64");
    expect(resolveArtifactPlatform("PixCode-1.0.0-linux-arm64.AppImage", "1.0.0")).toBe(
      "linux-arm64",
    );
    expect(resolveArtifactPlatform("PixCode-1.0.0-mac-arm64.zip", "1.0.0")).toBe("darwin-arm64");
    expect(resolveArtifactPlatform("PixCode-1.0.0-mac-x64.dmg", "1.0.0")).toBe("darwin-x64");
    expect(resolveArtifactPlatform("PixCode-1.0.0-win-x64.exe", "1.0.0")).toBe("windows-x64");
    expect(resolveArtifactPlatform("PixCode-1.0.0-win-arm64.exe", "1.0.0")).toBe("windows-arm64");
  });

  it("ignores blockmaps, other versions and unrelated files", () => {
    expect(resolveArtifactPlatform("PixCode-1.0.0-mac-arm64.dmg.blockmap", "1.0.0")).toBeNull();
    expect(resolveArtifactPlatform("PixCode-0.9.0-linux-x64.AppImage", "1.0.0")).toBeNull();
    expect(
      resolveArtifactPlatform("PixCode Preview-1.0.0-mac-arm64_TEST.dmg", "1.0.0"),
    ).toBeNull();
    expect(resolveArtifactPlatform("unrelated.txt", "1.0.0")).toBeNull();
  });

  it("resolves the preview product identity on the preview channel", () => {
    expect(
      resolveArtifactPlatform("PixCode Preview-1.0.0-mac-arm64.dmg", "1.0.0", "PixCode Preview"),
    ).toBe("darwin-arm64");
  });
});
