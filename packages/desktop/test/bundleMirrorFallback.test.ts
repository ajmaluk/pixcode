import { describe, expect, it, vi } from "vitest";

// Simulate a build environment where intranet dependency sources are not configured (such as open source build): intranet address resolution throws an error.
vi.mock("../../../scripts/intranetDefaults.mjs", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveIntranetDepsBaseUrl: () => {
    throw new Error("Configure PIXCODE_DEPS_BASE_URL or INTRANET_MACHINE_HOST");
  },
}));

const {
  OFFICIAL_ELECTRON_BUILDER_BINARIES_MIRROR,
  resolveElectronBuilderBinariesMirror,
  shouldRetryElectronBuilderFailure,
} = await import("../scripts/bundle.mjs");

describe("The electron-builder binaries image when the intranet dependency source is not configured", () => {
  it("Fall back to the official release download address, and packaging will not fail due to missing intranet address", () => {
    expect(resolveElectronBuilderBinariesMirror({})).toBe(
      OFFICIAL_ELECTRON_BUILDER_BINARIES_MIRROR,
    );
  });

  it("Explicitly configured images still take precedence", () => {
    expect(
      resolveElectronBuilderBinariesMirror({
        ELECTRON_BUILDER_BINARIES_MIRROR: "https://example.test/electron-builder-binaries/",
      }),
    ).toBe("https://example.test/electron-builder-binaries/");
  });
});

describe("electron-builder transient download failures", () => {
  it("Retries HTTP 5xx answers from the builder binary mirror", () => {
    // Regression: AppImage tool download received "Response code 500" once and failed the Linux build
    // without a retry, because only 404/network signals were considered transient.
    expect(
      shouldRetryElectronBuilderFailure("HTTPError: Response code 500 (Internal Server Error)"),
    ).toBe(true);
    expect(shouldRetryElectronBuilderFailure("Response code 503 (Service Unavailable)")).toBe(true);
  });

  it("Does not retry non-transient client errors", () => {
    expect(shouldRetryElectronBuilderFailure("Response code 404 (Not Found)")).toBe(false);
    expect(shouldRetryElectronBuilderFailure("error TS2322: Type mismatch")).toBe(false);
  });
});
