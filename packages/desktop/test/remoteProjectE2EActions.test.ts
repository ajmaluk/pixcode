import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  connectRemoteSourceFromSettings,
  disconnectRemoteSource,
  reconnectRemoteProject,
} from "./e2e/helpers/remote-project-actions.js";

vi.mock("./e2e/helpers/desktop-app.js", () => ({
  clickTestIdByDom: vi.fn(),
  waitForTestIdByDom: vi.fn(),
  readSettings: async () => ({
    sourceServers: [{ sourceServerId: "source-b", displayName: "device-b" }],
  }),
}));
vi.mock("./e2e/helpers/ssh-remote-p0.js", () => ({
  readRemoteTabSnapshot: async () => ({ workspacePath: "/work" }),
  waitForRemoteTab: vi.fn(),
  waitForSSHDirectoryStep: vi.fn(),
}));
vi.mock("./e2e/helpers/workspace-agent-warmup.js", () => ({ selectTaskOrganizeMode: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

function install(document: object) {
  vi.stubGlobal("browser", {
    execute: async (fn: (...args: unknown[]) => unknown, ...args: unknown[]) =>
      runInNewContext(`(${fn.toString()})(...args)`, { document, args }),
    waitUntil: async (predicate: () => Promise<boolean>) => {
      if (!(await predicate())) throw new Error("entry unavailable");
    },
  });
}

describe("Project Navigation E2E Action Attribution", () => {
  it.each([
    { name: "work", explicit: false },
    { name: "work (8)", explicit: true },
  ])(
    "Project $name waits for the new draft generation according to the remote identity, retaining the real display name",
    async ({ name, explicit }) => {
      const identity = "remote:server:source-b:/work";
      const workspace = { draftFocusVersion: 4 };
      const click = vi.fn(() => {
        workspace.draftFocusVersion++;
      });
      const input = { closest: () => ({ dataset: { sessionId: "draft" } }) };
      const document = {
        querySelectorAll: () => [input],
        querySelector: () => ({
          innerText: name,
          querySelector: () => ({ click, disabled: false }),
        }),
      };
      const window = {
        __pixcodeTabStoreE2E: { getState: () => ({ activeWorkspaceIdentity: identity }) },
        __pixcodeSessionStoreE2E: { getState: () => ({ workspaces: { [identity]: workspace } }) },
      };
      vi.stubGlobal("$", () => ({
        waitForDisplayed: vi.fn(),
        getAttribute: async (attribute: string) =>
          attribute === "data-project-name" ? name : identity,
        moveTo: vi.fn(),
        $: () => ({ click }),
      }));
      const performActions = vi.fn();
      vi.stubGlobal("browser", {
        execute: async (fn: (...args: unknown[]) => unknown, ...args: unknown[]) =>
          runInNewContext(`(${fn.toString()})(...args)`, { document, window, args }),
        waitUntil: async (predicate: () => Promise<boolean>) => {
          if (!(await predicate())) throw new Error("remote draft generation was not recognized");
        },
        performActions,
        releaseActions: vi.fn(),
      });
      await startDraftFromProject("/work", explicit ? { workspaceIdentity: identity } : {});
      expect(click).toHaveBeenCalledOnce();
      // Project details hover card will cover the dialog area: you must move the pointer out of the project row after creating a new draft.
      expect(performActions).toHaveBeenCalledOnce();
      expect(workspace.draftFocusVersion).toBe(5);
    },
  );

  it("The menu will not be switched again when the project view is ready to avoid reversing the menu state after adjacent disconnections and reconnections.", async () => {
    const { selectTaskOrganizeMode } = await vi.importActual<
      typeof import("./e2e/helpers/workspace-agent-warmup.js")
    >("./e2e/helpers/workspace-agent-warmup.js");
    const click = vi.fn();
    vi.stubGlobal("$", (selector: string) => {
      if (selector === '[data-testid="project-section"]') return { isDisplayed: async () => true };
      return {
        click,
        waitForClickable: async () => {
          throw new Error("menu opened again");
        },
      };
    });
    await selectTaskOrganizeMode(["Projects"]);
    expect(click).not.toHaveBeenCalled();
  });

  it("Disconnect and wait for the specified project to be offline. Other offline projects or old settings cannot be projected as completed.", async () => {
    const identity = "remote:server:source-b:/work";
    const project = { dataset: { connectionState: "online" } };
    // RDUX-13: Disconnected in the "More" menu of the device row, the menu item copy has a task continuation prompt.
    const disconnect = {
      textContent: "DisconnectDisconnect: remote tasks keep running after disconnect.",
      hasAttribute: () => false,
      click: vi.fn(),
    };
    vi.stubGlobal("$", () => ({ click: vi.fn() }));
    install({
      querySelectorAll: (selector: string) =>
        selector === '[role="menu"] [role="menuitem"]' ? [disconnect] : [],
      querySelector: (selector: string) => {
        if (selector === `[data-project-workspace-identity=${JSON.stringify(identity)}]`)
          return project;
        return { dataset: { connectionState: "offline" } };
      },
    });
    await expect(
      disconnectRemoteSource("source-b", "E2E_SCOPE", { workspaceIdentities: [identity] }),
    ).rejects.toThrow("Target project is not offline");
    expect(disconnect.click).toHaveBeenCalled();
    project.dataset.connectionState = "offline";
    await expect(
      disconnectRemoteSource("source-b", "E2E_SCOPE", { workspaceIdentities: [identity] }),
    ).resolves.toBeUndefined();
  });

  it("New drafts in the same directory only click on the project with the specified Source and do not use the global task entry.", async () => {
    const clicks = [vi.fn(), vi.fn()];
    const identities = ["remote:server:a:/work", "remote:server:b:/work"];
    vi.stubGlobal("$", (selector: string) => {
      const index = identities.findIndex(
        (identity) => selector === `[data-project-workspace-identity=${JSON.stringify(identity)}]`,
      );
      if (index < 0) throw new Error(`project not located by Source identity: ${selector}`);
      return {
        waitForDisplayed: vi.fn(),
        getAttribute: async () => "work",
        moveTo: vi.fn(),
        $: (action: string) => {
          expect(action).toBe('[data-testid="virtual-project-create-task"]');
          return { click: clicks[index] };
        },
      };
    });
    const performActions = vi.fn();
    vi.stubGlobal("browser", {
      execute: async () => true,
      waitUntil: async (predicate: () => Promise<boolean>) => {
        expect(await predicate()).toBe(true);
      },
      performActions,
      releaseActions: vi.fn(),
    });
    await startDraftFromProject("/work", { workspaceIdentity: identities[1] });
    expect(performActions).toHaveBeenCalledOnce();
    expect(clicks[0]).not.toHaveBeenCalled();
    expect(clicks[1]).toHaveBeenCalledOnce();
  });

  it("Disconnect the matching device and click on the other Source that appears first.", async () => {
    const triggers: string[] = [];
    // Menu items are rendered in the Portal; ownership is determined by the device row that opens the menu, and the trigger button must be positioned by sourceServerId.
    vi.stubGlobal("$", (selector: string) => ({ click: async () => triggers.push(selector) }));
    const disconnect = { textContent: "Disconnect", hasAttribute: () => false, click: vi.fn() };
    install({ querySelectorAll: () => [disconnect], querySelector: () => null });
    vi.stubGlobal("browser", {
      execute: async (fn: (...args: unknown[]) => unknown, ...args: unknown[]) =>
        runInNewContext(`(${fn.toString()})(...args)`, {
          document: { querySelectorAll: () => [disconnect], querySelector: () => null },
          args,
        }),
      waitUntil: async (predicate: () => Promise<boolean>) => {
        if (!(await predicate())) throw new Error("entry unavailable");
      },
      keys: vi.fn(),
    });
    await disconnectRemoteSource("source-b", "E2E_SCOPE");
    expect(triggers).toEqual([
      '[data-source-server-card="source-b"] [data-device-row-actions] button[aria-haspopup="menu"]',
    ]);
    expect(disconnect.click).toHaveBeenCalledOnce();
  });

  it("The connection only clicks on the inline main action in the specified Source device row.", async () => {
    const connect = {
      innerText: "Connect",
      disabled: false,
      getClientRects: () => [1],
      click: vi.fn(),
    };
    const selectors: string[] = [];
    install({
      querySelectorAll: (selector: string) => {
        selectors.push(selector);
        return selector.startsWith('[data-source-server-card="source-b"]') ? [connect] : [];
      },
    });
    await connectRemoteSourceFromSettings("source-b", "E2E_SCOPE");
    expect(selectors).toEqual([
      '[data-source-server-card="source-b"] [data-device-row-actions] button',
    ]);
    expect(connect.click).toHaveBeenCalledOnce();
  });

  it("Projects with the same path and different Source will only reconnect to the specified identity", async () => {
    const clicks = [vi.fn(), vi.fn()];
    let selected = -1;
    // The entry has been changed to the real WebDriver's project menu, and the fixture selects rows by authoritative identity.
    vi.stubGlobal("$", (selector: string) => {
      if (selector === '[data-testid="virtual-project-connect"]')
        return { click: () => clicks[selected]() };
      const keys = ["remote:server:a:/work", "remote:server:b:/work"];
      const index = keys.findIndex(
        (key) => selector === `[data-project-workspace-identity=${JSON.stringify(key)}]`,
      );
      if (index < 0) throw new Error(`unknown project: ${selector}`);
      return {
        waitForDisplayed: vi.fn(),
        moveTo: vi.fn(),
        $: (menu: string) => {
          expect(menu).toBe('[data-testid="virtual-project-menu"]');
          return {
            click: () => {
              selected = index;
            },
          };
        },
      };
    });
    await reconnectRemoteProject("remote:server:b:/work", "E2E_SCOPE");
    expect(clicks[0]).not.toHaveBeenCalled();
    expect(clicks[1]).toHaveBeenCalledOnce();
  });
});
