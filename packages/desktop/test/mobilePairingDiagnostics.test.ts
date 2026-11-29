import { describe, expect, it } from "vitest";
import { redactMobileDiagnosticText } from "./e2e/helpers/mobile-pairing.js";

describe("Desensitization of evidence of mobile phone pairing failure", () => {
  it("Remove full links and separate query/hash pairings", () => {
    const url = "https://mobile.test/remote/?pairingKey=query-secret#token=hash-secret";
    const value = redactMobileDiagnosticText(`goto ${url}; query-secret; hash-secret`, url);
    expect(value).toContain("https://mobile.test/remote/");
    expect(value).not.toContain("query-secret");
    expect(value).not.toContain("hash-secret");
    expect(value).not.toContain("pairingKey=");
  });
  it("Keep resource paths to locate loading errors and remove query parameters from other URLs", () => {
    const value = redactMobileDiagnosticText(
      "failed https://cdn.test/assets/main.js?signature=private: ERR_CONNECTION_RESET",
      "https://mobile.test/remote/?key=one-time-key",
    );
    expect(value).toBe("failed https://cdn.test/assets/main.js ERR_CONNECTION_RESET");
  });
});

it("The homepage of the new mobile phone is subject to the content of the specified project being ready, and does not wait for the retired pairing copy.", async () => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { vi } = await import("vitest");
  const { openMobilePairingPage } = await import("./e2e/helpers/mobile-pairing.js");
  const { artifactDir, readySelector } = {
    artifactDir: await mkdtemp(join(tmpdir(), "mobile-pairing-")),
    readySelector: '[data-testid="task-item-remote-fixture"]',
  };
  let ready = false;
  const content = {
    or: () => ({
      first: () => ({
        waitFor: async () => {
          ready = true;
        },
      }),
    }),
    waitFor: async () => {
      expect(ready).toBe(true);
    },
  };
  const page = {
    on: vi.fn(),
    off: vi.fn(),
    goto: vi.fn(),
    locator: (selector: string) => {
      expect(selector).toBe(readySelector);
      return content;
    },
    getByTestId: () => ({ isVisible: async () => false }),
    getByText: () => {
      throw new Error("legacy pairing copy has been removed");
    },
  };
  try {
    await openMobilePairingPage(
      page as unknown as import("playwright-core").Page,
      "https://mobile.test/remote/?key=fixture",
      { artifactDir, readySelector, caseMarker: "E2E_MOBILE", phase: "initial" },
    );
    expect(ready).toBe(true);
  } finally {
    await rm(artifactDir, { recursive: true, force: true });
  }
});
