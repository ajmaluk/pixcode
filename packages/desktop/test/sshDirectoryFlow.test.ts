import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ServiceChannels } from "@pixcode/shared";
import {
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { clickTestIdByDom, clickTestIdByWebDriver } from "#e2e/helpers/desktop-app";
import { callHandoffHost } from "#e2e/helpers/remote-project-handoff-probe";
import { openSSHRemoteDialog, openSSHSourceDirectory } from "#e2e/helpers/ssh-remote-p0";

vi.mock("./e2e/helpers/desktop-app.js", () => ({
  clickTestIdByDom: vi.fn(),
  clickTestIdByWebDriver: vi.fn(),
  hoverTestIdByWebDriver: vi.fn(),
  setInputValueByTestIdDom: vi.fn(),
  waitForWorkspaceApp: vi.fn(),
  waitForTestIdByDom: vi.fn(),
}));
vi.mock("./e2e/helpers/custom-openai-provider-store.js", () => ({}));
vi.mock("./e2e/helpers/v4-conversation.js", () => ({ startNewV4Draft: vi.fn() }));

vi.mock("./e2e/helpers/remote-project-handoff-probe.js", () => ({
  installHandoffRpcProbe: vi.fn(),
  callHandoffHost: vi.fn(async () => ({
    profiles: [
      {
        transport: "ssh",
        lifecycleState: "active",
        sourceServerId: "known-source",
        target: { kind: "ssh", host: "127.0.0.1", port: 43210, username: "dev" },
      },
    ],
  })),
}));
const target = { host: "127.0.0.1", port: 43210, username: "dev", password: "fixture" };

function button(text: string, disabled = false) {
  return { innerText: text, disabled, getClientRects: () => [1], click: vi.fn() };
}

function installBrowserFixture(directoryLabel: string, disabled = false, settingsOpen = false) {
  const directoryButton = button(directoryLabel, disabled);
  const newConnectionButton = { ...button("New connection"), textContent: "New connection" };
  const sidebarButton = button("Chat on this device");
  const sidebar = {
    innerText: "dev@127.0.0.1:43210 sidebar",
    querySelectorAll: () => [sidebarButton],
  };
  const card = {
    innerText: "Test device dev@127.0.0.1:43210 connected",
    querySelector: () => (disabled ? null : directoryButton),
    querySelectorAll: () => [directoryButton],
  };
  const dialog = {
    querySelectorAll: (selector: string) =>
      ["section", "[data-remote-source-server-id]"].includes(selector) ? [card] : [directoryButton],
  };
  const document = {
    querySelector: (selector: string) =>
      selector.includes("ssh-dialog")
        ? dialog
        : selector.includes("settings-page")
          ? { querySelectorAll: () => [newConnectionButton] }
          : null,
    querySelectorAll: (selector: string) =>
      selector === "section"
        ? [sidebar, card]
        : selector === '[role="dialog"] button'
          ? [{ textContent: "Add connection", click: vi.fn() }]
          : [sidebarButton, directoryButton],
  };
  vi.stubGlobal("$", (selector: string) => ({
    waitForDisplayed: async () => {
      if (selector.includes("data-device-id") && disabled) throw new Error("saved device missing");
    },
    isDisplayed: async () => selector.includes("settings-page") && settingsOpen,
    click: selector.includes("data-device-id") ? directoryButton.click : vi.fn(),
  }));
  vi.stubGlobal("browser", {
    // Use a standalone VM to execute real browser callbacks to catch misuse of Node closure constants.
    execute: async (fn: (...args: unknown[]) => unknown, ...args: unknown[]) =>
      runInNewContext(`(${fn.toString()})(...args)`, {
        document,
        args,
        window: { __remoteProjectHandoffRpc: { ready: true } },
      }),
    waitUntil: async (predicate: () => Promise<boolean>, options: { timeoutMsg: string }) => {
      if (!(await predicate())) throw new Error(options.timeoutMsg);
    },
  });
  return { directoryButton, sidebarButton, newConnectionButton };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("SSH project directory entry", () => {
  it("Special case for the connection wizard. Create a new connection from the settings page without entering the Host selection path created by the project.", async () => {
    const { newConnectionButton } = installBrowserFixture("Test device");
    await openSSHRemoteDialog("E2E_SSH_DIRECTORY", { entry: "settings" });
    expect(clickTestIdByDom).toHaveBeenCalledWith(TID_TASK_SETTINGS_BUTTON);
    expect(clickTestIdByDom).toHaveBeenCalledWith(
      testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"),
    );
    expect(newConnectionButton.click).toHaveBeenCalledOnce();
    expect(clickTestIdByWebDriver).not.toHaveBeenCalledWith("virtual-project-add");
  });

  it("If you are still on the settings page after canceling the independent wizard, you can directly reopen the connection without clicking on the blocked global settings entrance.", async () => {
    const { newConnectionButton } = installBrowserFixture("Test device", false, true);
    await openSSHRemoteDialog("E2E_SSH_DIRECTORY", { entry: "settings" });
    expect(clickTestIdByDom).not.toHaveBeenCalledWith(TID_TASK_SETTINGS_BUTTON);
    expect(newConnectionButton.click).toHaveBeenCalledOnce();
  });

  it("Select the device according to the real Source identity and do not click on the sidebar with the same name.", async () => {
    const { directoryButton, sidebarButton } = installBrowserFixture("Test device");
    await openSSHSourceDirectory(target, "E2E_SSH_DIRECTORY");
    expect(callHandoffHost).toHaveBeenCalledWith(
      ServiceChannels.SourceServerManagement,
      "getSnapshot",
    );
    expect(clickTestIdByWebDriver).toHaveBeenCalledWith("virtual-project-device");
    expect(clickTestIdByWebDriver).toHaveBeenCalledWith("virtual-project-browse");
    expect(directoryButton.click).toHaveBeenCalledTimes(1);
    expect(sidebarButton.click).not.toHaveBeenCalled();
  });

  it("Missing report when device is not in selector, old card with the same name is not clicked", async () => {
    const { directoryButton } = installBrowserFixture("Choose another directory", true);
    await expect(openSSHSourceDirectory(target, "E2E_SSH_DIRECTORY")).rejects.toThrow(
      "saved device missing",
    );
    expect(directoryButton.click).not.toHaveBeenCalled();
  });
});
