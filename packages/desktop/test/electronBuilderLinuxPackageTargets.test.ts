import { describe, expect, it } from "vitest";
import desktopBuilderConfig from "../electron-builder.config.js";
import { resolveDesktopProductIdentity } from "../scripts/desktop-product-identity.mjs";

// Linux packaging target contract: rpm is an installation distribution format other than deb and cannot change the existing update link.
// latest.yml/electron-updater always uses AppImage as the update product on Linux.
// scripts/upload-oss.sh also parses update metadata by AppImage, so AppImage must be preserved.
describe("electron-builder Linux packaging target", () => {
  it("prerelease also generates a unified latest.yml", () => {
    expect(desktopBuilderConfig.detectUpdateChannel).toBe(false);
  });

  it("Linux simultaneously produces AppImage, deb, rpm and pacman installation packages", () => {
    const targets = desktopBuilderConfig.linux?.target ?? [];

    expect(targets).toContain("AppImage");
    expect(targets).toContain("deb");
    expect(targets).toContain("rpm");
    expect(targets).toContain("pacman");
  });

  it("The packageNames of rpm and deb are split by flavor and kept consistent", () => {
    // The production version and Preview must be two independent system packages: rpm. If you reuse the default package name,
    // dnf will treat the installation of another flavor as an upgrade replacement, aligned with the deb's packageName constraint.
    const identity = resolveDesktopProductIdentity();

    expect(desktopBuilderConfig.rpm?.packageName).toBe(identity.linuxPackageName);
    expect(desktopBuilderConfig.deb?.packageName).toBe(identity.linuxPackageName);
    expect(desktopBuilderConfig.pacman?.packageName).toBe(identity.linuxPackageName);
  });

  it("rpm adds the runtime library actually needed by Electron through fpm Requires", () => {
    // The default Requires of electron-builder's rpm do not contain mesa-libgbm/alsa-lib (Electron ELF's
    // DT_NEEDED actual dependency), the minimized RHEL will fail to start after uploading; it must be appended with fpm -d instead
    // The entire set of depends replaces the default Requires.
    expect(desktopBuilderConfig.rpm?.fpm).toContain("mesa-libgbm");
    expect(desktopBuilderConfig.rpm?.fpm).toContain("alsa-lib");
    expect(desktopBuilderConfig.rpm?.fpm).toContain("-d");
  });

  it("pacman uses Arch's native .pkg.tar.zst extension", () => {
    expect(desktopBuilderConfig.pacman?.artifactName).toContain(".pkg.tar.zst");
  });

  it("pacman explicitly declares the Arch runtime required for Electron startup", () => {
    const dependencies = desktopBuilderConfig.pacman?.depends ?? [];

    // Explicit dependencies must use the package names in Arch’s official repository to avoid the electron-builder era.
    // The default collection introduces removed packages such as libappindicator-gtk3/http-parser, causing pacman -U to fail.
    expect(dependencies).toEqual([
      "gtk3",
      "nss",
      "libxss",
      "libxtst",
      "libnotify",
      "alsa-lib",
      "mesa",
      "xdg-utils",
    ]);
  });

  it("pacman does not explicitly override electron-builder's default compression format", () => {
    // The default product of pacman in electron-builder 26.8.1 is zstd; filling in zstd explicitly will be blocked by other
    // Configuration schema rejects, so only extensions are constrained and the default compression format is not overridden in the configuration.
    expect(desktopBuilderConfig.pacman?.compression).toBeUndefined();
  });
});
