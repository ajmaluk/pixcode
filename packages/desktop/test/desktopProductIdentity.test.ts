import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  desktopProductIdentities,
  pixcodeBrand,
  resolveDesktopArtifactSuffix,
  resolveDesktopProductFlavor,
  resolveWindowsAppUserModelId,
  resolveWindowsAppUserModelIdForFlavor,
  resolveDesktopProductIdentity,
} from "../scripts/desktop-product-identity.mjs";

describe("desktop product identity", () => {
  it("publishes the authoritative developer and contact attribution", () => {
    expect(pixcodeBrand.developerName).toBe("Muhammed Ajmal U K (UTHAKKAN)");
    expect(pixcodeBrand.developerLocation).toBe("Kerala, India");
    expect(pixcodeBrand.homepage).toBe("https://pixcode.uthakkan.in");
    expect(pixcodeBrand.supportEmail).toBe("support@uthakkan.in");
    expect(pixcodeBrand.contactEmail).toBe("contact@uthakkan.in");
  });

  it("The release version of the root lock file is consistent with the build version", () => {
    // Merging upstream release commits only aligns the current version, does not restore the old upstream version, and does not recalculate dependency locks.
    const readRootJson = (name: string) =>
      JSON.parse(readFileSync(resolve(import.meta.dirname, "../../..", name), "utf8"));
    const version = readRootJson("package.json").version;
    const lock = readRootJson("package-lock.json");
    expect(lock.version).toBe(version);
    expect(lock.packages[""].version).toBe(version);
  });

  it("PIXCODE_ENV=test uses Preview identity that can be installed side-by-side with the production version", () => {
    expect(resolveDesktopProductIdentity({ PIXCODE_ENV: "test" })).toEqual({
      flavor: "preview",
      appId: "in.uthakkan.pixcode.preview",
      productName: "PixCode Preview",
      linuxExecutableName: "pixcode-preview",
      linuxPackageName: "pixcode-preview",
      cuaHelperInstallVariant: "preview",
    });
  });

  it("PIXCODE_PREVIEW_IDENTITY=1 causes production backend builds to use Preview identity instead", () => {
    // Separation of identity and backend environment: The same Preview identity can be connected to both the test backend and the production backend.
    for (const flag of ["1", " 1 "]) {
      const env = { PIXCODE_ENV: "production", PIXCODE_PREVIEW_IDENTITY: flag };
      expect(resolveDesktopProductFlavor(env)).toBe("preview");
      expect(resolveDesktopProductIdentity(env)).toBe(desktopProductIdentities.preview);
    }
    for (const flag of ["", "0"]) {
      const env = { PIXCODE_ENV: "production", PIXCODE_PREVIEW_IDENTITY: flag };
      expect(resolveDesktopProductFlavor(env)).toBe("production");
    }
  });

  it("The switch only recognizes 1/0: other spells directly fail during the build phase, and cannot miss matches at the routing layer but are enabled at the script layer.", () => {
    // CI workflow rules and release gate do == "1" exact comparison; if the script layer then accepts true/yes/on,
    // `PIXCODE_PREVIEW_IDENTITY=true` will fall into the @electron/dev production acceptance directory but print out the Preview identity package.
    for (const flag of ["true", "yes", "on", "false", "no", "off", "2"]) {
      expect(() =>
        resolveDesktopProductFlavor({ PIXCODE_ENV: "production", PIXCODE_PREVIEW_IDENTITY: flag }),
      ).toThrow(/expected 1 or 0/);
    }
  });

  it("The test backend is always in Preview status, and the switch cannot turn it into official PixCode.", () => {
    expect(
      resolveDesktopProductFlavor({ PIXCODE_ENV: "test", PIXCODE_PREVIEW_IDENTITY: "0" }),
    ).toBe("preview");
    expect(
      resolveDesktopProductFlavor({ PIXCODE_ENV: "test", PIXCODE_PREVIEW_IDENTITY: "1" }),
    ).toBe("preview");
  });

  it("The product suffix only marks the backend environment, and the Preview package of the production backend is distinguished by productName", () => {
    expect(resolveDesktopArtifactSuffix({ PIXCODE_ENV: "test" })).toBe("_TEST");
    expect(resolveDesktopArtifactSuffix({ PIXCODE_ENV: "production" })).toBe("");
    expect(
      resolveDesktopArtifactSuffix({ PIXCODE_ENV: "production", PIXCODE_PREVIEW_IDENTITY: "1" }),
    ).toBe("");
    expect(resolveDesktopArtifactSuffix({})).toBe("_TEST");
  });

  it("PIXCODE_ENV=production keeps the official package identity intact", () => {
    expect(resolveDesktopProductIdentity({ PIXCODE_ENV: "production" })).toBe(
      desktopProductIdentities.production,
    );
    expect(desktopProductIdentities.production).toEqual({
      flavor: "production",
      appId: "in.uthakkan.pixcode",
      productName: "PixCode",
      linuxExecutableName: "pixcode",
      linuxPackageName: "pixcode",
      cuaHelperInstallVariant: null,
    });
  });

  it("The official installation identity should not be mistakenly generated when the environment is not injected or is unknown.", () => {
    expect(resolveDesktopProductIdentity({}).flavor).toBe("preview");
    expect(resolveDesktopProductIdentity({ PIXCODE_ENV: "staging" }).flavor).toBe("preview");
  });

  it("The packaged Windows AUMID must be consistent with the NSIS appId", () => {
    expect(resolveWindowsAppUserModelId({ PIXCODE_ENV: "production" })).toBe(
      desktopProductIdentities.production.appId,
    );
    expect(resolveWindowsAppUserModelId({ PIXCODE_ENV: "test" })).toBe(
      desktopProductIdentities.preview.appId,
    );
    expect(
      resolveWindowsAppUserModelId({ PIXCODE_ENV: "production", PIXCODE_PREVIEW_IDENTITY: "1" }),
    ).toBe(desktopProductIdentities.preview.appId);
    // The main process takes the AUMID according to the compile-time flavor and does not depend on the environment variables on the machine after installation.
    expect(resolveWindowsAppUserModelIdForFlavor("preview")).toBe(
      desktopProductIdentities.preview.appId,
    );
    expect(resolveWindowsAppUserModelIdForFlavor("production")).toBe(
      desktopProductIdentities.production.appId,
    );
  });

  it("The development state continues to use independent AUMID to avoid contaminating the identity of the packaged version of the Shell.", () => {
    expect(resolveWindowsAppUserModelId({}, { isPackaged: false })).toBe(
      "in.uthakkan.pixcode.development",
    );
  });
});
