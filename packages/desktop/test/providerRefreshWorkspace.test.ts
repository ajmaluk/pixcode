import { runInNewContext } from "node:vm";
import { afterEach, expect, it, vi } from "vitest";
import { refreshSeededOpenAIProvidersThroughSettings } from "#e2e/helpers/custom-openai-provider";
import { waitForWorkspaceApp } from "#e2e/helpers/desktop-app";

vi.mock("#e2e/helpers/desktop-app", () => ({
  DEFAULT_WORKSPACE: "/fixture/PixCodeProject",
  clickTestIdByDom: vi.fn(),
  waitForWorkspaceApp: vi.fn(),
}));
vi.mock("#e2e/helpers/custom-openai-provider-store", () => ({}));
vi.mock("#e2e/helpers/upstream-provider", () => ({}));
vi.mock("#e2e/helpers/e2e-electron-reload", () => ({}));
vi.mock("#e2e/helpers/personal-provider-settings", () => ({}));
vi.mock("#e2e/helpers/provider-model-metadata-dialog", () => ({}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function install() {
  const document = {
    body: { innerText: "Fixture provider" },
    querySelectorAll: () => [
      {
        getAttribute: (name: string) => (name === "aria-label" ? "Refresh" : null),
        disabled: false,
        click: vi.fn(),
      },
    ],
  };
  const window = {
    __pixcodeTabStoreE2E: { getState: () => ({ activeWorkspacePath: "/fixture/unclassified" }) },
  };
  vi.stubGlobal("$", () => ({ waitForDisplayed: vi.fn() }));
  vi.stubGlobal("browser", {
    execute: async (fn: (...args: unknown[]) => unknown, ...args: unknown[]) =>
      runInNewContext(`(${fn.toString()})(...args)`, { document, window, args }),
    waitUntil: async (predicate: () => Promise<boolean>) => {
      expect(await predicate()).toBe(true);
    },
  });
}

it("After refreshing the Personal provider, return to the original uncategorized workspace without waiting for the inactive default project", async () => {
  install();
  await refreshSeededOpenAIProvidersThroughSettings(["Fixture provider"]);
  expect(waitForWorkspaceApp).toHaveBeenCalledWith("/fixture/unclassified", 30_000);
});

it("Explicitly specified return workspaces take precedence", async () => {
  install();
  await refreshSeededOpenAIProvidersThroughSettings(["Fixture provider"], {
    workspacePath: "/explicit",
  });
  expect(waitForWorkspaceApp).toHaveBeenCalledWith("/explicit", 30_000);
});
