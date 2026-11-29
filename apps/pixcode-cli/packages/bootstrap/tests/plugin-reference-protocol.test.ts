// plugins/referenceCatalog protocol contract regression (docs/plugin-reference-mention.md §5):
// session authority (app that freezes catalog and reads session record directly), workspace authority
// (resolvePixCodePlugins real-time projection), fail closed when the session does not exist (do not roll back the workspace).
// Mechanical evidence for catalog construction and conflict semantics is in core (plugin-reference.test.ts).
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

// Same reason as plugins-protocol.test.ts: the protocol handler's user config resolution must be isolated from the real HOME.
// Reason for repair: vi.mock factory will be promoted to the top of the module. If a temporary directory is first created in the module scope and then referenced,
// Any homedir() call during the import period in the dependency chain will hit the TDZ; here, the directory creation is placed inside the factory.
vi.mock("node:os", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:os")>();
  const { mkdtempSync } = await import("node:fs");
  const { join: joinPath } = await import("node:path");
  const fakeHome = mkdtempSync(joinPath(actual.tmpdir(), "pixcode-plugin-reference-home-"));
  (globalThis as { __pluginReferenceFakeHome?: string }).__pluginReferenceFakeHome = fakeHome;
  return { ...actual, homedir: () => fakeHome };
});

import {
  pixcodeProtocolMethods,
  pixcodePluginsReferenceCatalogParamsSchema,
  pixcodePluginsReferenceCatalogResultSchema,
} from "@pixcode/shared";
import type { PluginReferenceCatalog } from "@pixcode/contracts";
import { getPluginReferenceCatalog } from "../src/pixcode-protocol/plugin-reference-catalog.js";
import type {
  PixCodeProtocolAgentServerContext,
  PixCodeProtocolSessionRecord,
} from "../src/pixcode-protocol/server-types.js";

afterAll(async () => {
  const fakeHome = (globalThis as { __pluginReferenceFakeHome?: string }).__pluginReferenceFakeHome;
  if (fakeHome) {
    await rm(fakeHome, { force: true, recursive: true });
  }
});

const SESSION_CATALOG: PluginReferenceCatalog = {
  plugins: [
    {
      pluginId: "frozen@mkt-a",
      name: "frozen",
      marketplace: "mkt-a",
      enabled: true,
      conflictingPluginIds: [],
      skillQualifiedNames: ["frozen:probe"],
      mcpServerNames: ["plugin:frozen:main"],
      subagentNames: ["frozen:reviewer"],
      rootPath: "/plugins/frozen",
    },
  ],
};

function contextWithSession(sessionId: string): PixCodeProtocolAgentServerContext {
  const record = {
    app: {
      getPluginReferenceCatalog: () => SESSION_CATALOG,
    },
  } as unknown as PixCodeProtocolSessionRecord;
  return {
    sessions: new Map([[sessionId, record]]),
  } as unknown as PixCodeProtocolAgentServerContext;
}

describe("plugins/referenceCatalog protocol", () => {
  it("registers the protocol method and schemas", () => {
    expect(pixcodeProtocolMethods.pluginsReferenceCatalog).toBe("plugins/referenceCatalog");
    expect(() =>
      pixcodePluginsReferenceCatalogParamsSchema.parse({
        workspace: { workspacePath: "/w", workspaceKey: "/w" },
        sessionId: "sess_x",
      }),
    ).not.toThrow();
    expect(() =>
      pixcodePluginsReferenceCatalogResultSchema.parse({
        authority: "workspace",
        plugins: [
          {
            pluginId: "demo@mkt",
            name: "demo",
            marketplace: "mkt",
            icon: "https://cdn.example.com/demo.png",
            // display-only localized display name projection (along with icon precedent): Picker display/search only.
            displayName: "Demo Plugin",
            displayNameI18n: { },
            description: "Demo description",
            descriptionI18n: { },
            enabled: true,
            conflictingPluginIds: [],
            skillQualifiedNames: [],
            mcpServerNames: [],
            subagentNames: [],
          },
        ],
      }),
    ).not.toThrow();
  });

  it("serves the session-owned frozen catalog when sessionId resolves (identifiers-only)", async () => {
    const result = await getPluginReferenceCatalog(contextWithSession("sess_a"), {
      workspace: { workspacePath: "/w", workspaceKey: "/w" },
      sessionId: "sess_a",
    });
    expect(result.authority).toBe("session");
    const enriched = await getPluginReferenceCatalog(
      contextWithSession("sess_a"),
      {
        workspace: { workspacePath: "/w", workspaceKey: "/w" },
        sessionId: "sess_a",
      },
      true,
    );
    expect(enriched.plugins.map((x) => x.pluginId)).toEqual(["frozen@mkt-a"]);
    expect(enriched.plugins[0]?.category).toBe("other");
    expect(result.plugins).toEqual([
      {
        pluginId: "frozen@mkt-a",
        name: "frozen",
        marketplace: "mkt-a",
        enabled: true,
        conflictingPluginIds: [],
        skillQualifiedNames: ["frozen:probe"],
        mcpServerNames: ["plugin:frozen:main"],
        subagentNames: ["frozen:reviewer"],
      },
    ]);
    expect(() => pixcodePluginsReferenceCatalogResultSchema.parse(result)).not.toThrow();
  });

  it("fails closed when the sessionId is unknown instead of falling back to workspace authority", async () => {
    await expect(
      getPluginReferenceCatalog(contextWithSession("sess_a"), {
        workspace: { workspacePath: "/w", workspaceKey: "/w" },
        sessionId: "sess_missing",
      }),
    ).rejects.toThrow(/Session is not active/);
  });

  it("serves the live workspace catalog when no sessionId is provided (draft picker)", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-reference-workspace-"));
    const previousStorageDir = process.env.PIXCODE_STORAGE_DIR;
    process.env.PIXCODE_STORAGE_DIR = join(root, "cli");
    try {
      const result = await getPluginReferenceCatalog({} as PixCodeProtocolAgentServerContext, {
        workspace: { workspacePath: root, workspaceKey: root },
      });
      expect(result.authority).toBe("workspace");
      expect(() => pixcodePluginsReferenceCatalogResultSchema.parse(result)).not.toThrow();
      // workspace catalog from current findings: Entries must have a stable `name@marketplace` id and no rootPath.
      for (const entry of result.plugins) {
        expect(entry.pluginId).toBe(`${entry.name}@${entry.marketplace}`);
      }
      const pixcodeGuide = result.plugins.find(
        (entry) => entry.pluginId === "pixcode-guide@pixcode-plugins-official",
      );
      expect(pixcodeGuide?.icon).toBe(
        "https://pixcode.uthakkan.in/plugins/assets/pixcode-guide/icon.png",
      );
      // The localized display name of the built-in seed listing enters the catalog along the display-only channel.
      // For Picker Chinese search/display (plugin @ reference Chinese search).
      expect(pixcodeGuide?.category).toBeUndefined();
      const enriched = await getPluginReferenceCatalog(
        {} as PixCodeProtocolAgentServerContext,
        {
          workspace: { workspacePath: root, workspaceKey: root },
        },
        true,
      );
      expect(enriched.plugins.find((x) => x.pluginId === pixcodeGuide?.pluginId)?.category).toBe(
        "utilities",
      );
      expect(enriched.plugins.map((x) => x.pluginId)).toEqual(
        result.plugins.map((x) => x.pluginId),
      );
      expect(() => pixcodePluginsReferenceCatalogResultSchema.parse(enriched)).not.toThrow();
      expect(pixcodeGuide?.displayName).toBe("PixCode Guide");
      expect(pixcodeGuide?.displayNameI18n?.["zh-CN"]).toBe("PixCode Guide");
      expect(pixcodeGuide?.description).toEqual(expect.any(String));
      expect(pixcodeGuide?.descriptionI18n?.["zh-CN"]).toEqual(expect.any(String));
      expect(
        enriched.plugins.find((x) => x.pluginId === pixcodeGuide?.pluginId)?.descriptionI18n,
      ).toEqual(pixcodeGuide?.descriptionI18n);
    } finally {
      if (previousStorageDir === undefined) delete process.env.PIXCODE_STORAGE_DIR;
      else process.env.PIXCODE_STORAGE_DIR = previousStorageDir;
      await rm(root, { force: true, recursive: true });
    }
  });
});
