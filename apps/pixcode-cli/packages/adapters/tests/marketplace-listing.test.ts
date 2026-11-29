import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { describeMarketplacePlugin } from "../src/plugins/index.js";
import {
  loadMarketplaceManifestSync,
  normalizeAuthorValue,
  parseEntryExtensionSummary,
  parseEntryStoreListing,
} from "../src/plugins/marketplace.js";

// Parsing test of store information (Store Listing) and featured curation list:
// input shape-aligned official CDN directory schema (description_i18n / displayName_i18n / author object etc.),
// See docs/plugin-marketplace-ui-ux.md "Data model and schema extension".
describe("marketplace store listing", () => {
  const cleanups: string[] = [];
  afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((dir) => rm(dir, { force: true, recursive: true })));
  });

  async function makeStorageRoot(prefix: string): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), prefix));
    cleanups.push(dir);
    return dir;
  }

  it("parses listing fields and top-level featured from a CDN-shaped manifest", async () => {
    const storageRoot = await makeStorageRoot("pixcode-marketplace-listing-");
    const marketplaceDir = join(storageRoot, "marketplaces", "pixcode-plugins-official");
    await mkdir(marketplaceDir, { recursive: true });
    await writeFile(
      join(marketplaceDir, "marketplace.json"),
      JSON.stringify({
        name: "pixcode-plugins-official",
        description: "Official PixCode plugins marketplace",
        featured: ["example-plugin", " ", 42, "another"],
        plugins: [
          {
            name: "example-plugin",
            description: "A minimal template plugin",
            description_i18n: { "zh-CN": "A minimal template plugin" },
            displayName: "Example Plugin",
            displayName_i18n: { "zh-CN": "Example Plugin" },
            version: "0.1.1",
            author: { name: "PixCode", url: "https://pixcode.uthakkan.in" },
            category: "template",
            icon: "https://pixcode.uthakkan.in/icons/example.png",
            homepage: "https://pixcode.uthakkan.in/plugins/example",
            privacyPolicy: "https://pixcode.uthakkan.in/privacy",
            termsOfService: "https://pixcode.uthakkan.in/terms",
            heroImage: "https://pixcode.uthakkan.in/hero/example.png",
            examplePrompts: ["Try the example"],
            examplePrompts_i18n: { "zh-CN": ["Try the example"] },
            requiresPaidPlan: true,
            source: {
              source: "url",
              type: "zip",
              url: "https://cdn.example/x.zip",
              sha256: "a".repeat(64),
            },
          },
          {
            // Entries without any store fields: listing must default and not be an empty object.
            name: "bare-plugin",
            source: { source: "github", repo: "acme/bare-plugin" },
          },
          {
            // requiresPaidPlan only recognizes Boolean true: ambiguous writing methods are handled as no package required.
            name: "ambiguous-plan-plugin",
            requiresPaidPlan: "true",
            source: { source: "github", repo: "acme/ambiguous" },
          },
        ],
      }),
    );

    const manifest = loadMarketplaceManifestSync(storageRoot, "pixcode-plugins-official");
    expect(manifest).not.toBeNull();
    // Featured only retains non-empty strings and maintains order.
    expect(manifest?.featured).toEqual(["example-plugin", "another"]);

    const example = manifest?.plugins.find((entry) => entry.name === "example-plugin");
    expect(example?.listing).toEqual({
      displayName: "Example Plugin",
      displayNameI18n: { "zh-CN": "Example Plugin" },
      descriptionI18n: { "zh-CN": "A minimal template plugin" },
      icon: "https://pixcode.uthakkan.in/icons/example.png",
      category: "template",
      author: "PixCode",
      authorUrl: "https://pixcode.uthakkan.in",
      homepage: "https://pixcode.uthakkan.in/plugins/example",
      privacyPolicy: "https://pixcode.uthakkan.in/privacy",
      termsOfService: "https://pixcode.uthakkan.in/terms",
      heroImage: "https://pixcode.uthakkan.in/hero/example.png",
      examplePrompts: ["Try the example"],
      examplePromptsI18n: { "zh-CN": ["Try the example"] },
      requiresPaidPlan: true,
    });

    const bare = manifest?.plugins.find((entry) => entry.name === "bare-plugin");
    expect(bare?.listing).toBeUndefined();

    const ambiguous = manifest?.plugins.find((entry) => entry.name === "ambiguous-plan-plugin");
    expect(ambiguous?.listing).toBeUndefined();
  });

  it("normalizes author from string and object forms", () => {
    expect(normalizeAuthorValue("Acme")).toEqual({ name: "Acme" });
    expect(normalizeAuthorValue({ name: "PixCode", url: "https://pixcode.uthakkan.in" })).toEqual({
      name: "PixCode",
      url: "https://pixcode.uthakkan.in",
    });
    expect(normalizeAuthorValue("   ")).toBeUndefined();
    expect(normalizeAuthorValue(42)).toBeUndefined();
    expect(parseEntryStoreListing({ name: "x", author: "Acme" })).toEqual({ author: "Acme" });
  });

  it("preserves publisher classification independently of usage category", () => {
    expect(parseEntryStoreListing({ publisherType: "community", category: "productivity" }))
      .toEqual({ publisherType: "community", category: "productivity" });
    expect(parseEntryStoreListing({ publisherType: "official" }))
      .toEqual({ publisherType: "official" });
    expect(parseEntryStoreListing({ publisherType: "personal" })).toBeUndefined();
    expect(parseEntryStoreListing({ publisherType: true })).toBeUndefined();
  });

  // Targeted display by login area (docs/plugin-marketplace-ui-ux.md): only keep cn/global and remove duplicates;
  // Unknown values ​​​​are ignored and no error is reported. Default, non-array, and empty after filtering are not written, indicating that all areas are visible.
  it("keeps only known store regions and omits the field when nothing is left", () => {
    expect(parseEntryStoreListing({ regions: ["cn"] })).toEqual({ regions: ["cn"] });
    expect(parseEntryStoreListing({ regions: ["global"] })).toEqual({ regions: ["global"] });
    expect(parseEntryStoreListing({ regions: ["global", "cn", "cn"] })).toEqual({
      regions: ["cn", "global"],
    });
    expect(parseEntryStoreListing({ regions: ["cn", "mars", 1, null] })).toEqual({
      regions: ["cn"],
    });
    expect(parseEntryStoreListing({ name: "x" })).toBeUndefined();
    expect(parseEntryStoreListing({ regions: [] })).toBeUndefined();
    expect(parseEntryStoreListing({ regions: ["mars"] })).toBeUndefined();
    expect(parseEntryStoreListing({ regions: "cn" })).toBeUndefined();
    expect(parseEntryStoreListing({ regions: { cn: true } })).toBeUndefined();
  });

  // Extended summary (docs/plugins/plugin-publishing.md §4.2–4.3): CLI only transmits transparently, leaving only engines.pixcode and the string grants,
  // The range format is not checked; it is not included in the Store Listing, and is determined by the overview request parameters.
  it("parses the catalog extension summary and keeps only the two known keys", () => {
    expect(
      parseEntryExtensionSummary({
        extensionSummary: {
          engines: { pixcode: "^1.4.0", node: ">=20" },
          grants: ["sessions.fullAccess", 42, "notifications"],
          main: "./dist/extension.js",
        },
      }),
    ).toEqual({ engines: { pixcode: "^1.4.0" }, grants: ["sessions.fullAccess", "notifications"] });
    // The range format is not checked: writing methods that are not recognized by the App will be judged as incompatible by the App.
    expect(
      parseEntryExtensionSummary({ extensionSummary: { engines: { pixcode: ">=1.4.0 <3" } } }),
    ).toEqual({ engines: { pixcode: ">=1.4.0 <3" }, grants: [] });
    expect(parseEntryExtensionSummary({})).toBeUndefined();
    expect(parseEntryExtensionSummary({ extensionSummary: "^1.4.0" })).toBeUndefined();
    expect(parseEntryExtensionSummary({ extensionSummary: { grants: [] } })).toBeUndefined();
    expect(
      parseEntryExtensionSummary({ extensionSummary: { engines: { pixcode: "  " } } }),
    ).toBeUndefined();
    expect(
      parseEntryExtensionSummary({ extensionSummary: { engines: { pixcode: 1 } } }),
    ).toBeUndefined();
    expect(
      parseEntryStoreListing({
        extensionSummary: { engines: { pixcode: "^1.4.0" }, grants: [] },
      }),
    ).toBeUndefined();
  });

  it("returns manifest display metadata from describeMarketplacePlugin for installed plugins", async () => {
    const storageRoot = await makeStorageRoot("pixcode-describe-metadata-");
    const pluginRoot = join(storageRoot, "cache", "hello-market", "hello", "1.2.3");
    await mkdir(join(pluginRoot, ".pixcode-plugin"), { recursive: true });
    await writeFile(
      join(pluginRoot, ".pixcode-plugin", "plugin.json"),
      JSON.stringify({
        name: "hello",
        version: "1.2.3",
        description: "hello plugin",
        author: { name: "Acme", url: "https://acme.dev" },
        homepage: "https://acme.dev/hello",
      }),
    );
    await writeFile(
      join(storageRoot, "installed_plugins.json"),
      JSON.stringify({
        version: 1,
        plugins: [
          {
            id: "hello@hello-market",
            name: "hello",
            marketplace: "hello-market",
            version: "1.2.3",
            installPath: pluginRoot,
            installedAt: new Date(0).toISOString(),
            scope: "user",
          },
        ],
      }),
    );

    const result = await describeMarketplacePlugin({
      marketplace: "hello-market",
      name: "hello",
      storageRoot,
    });
    expect(result.metadata).toEqual({
      author: "Acme",
      authorUrl: "https://acme.dev",
      homepage: "https://acme.dev/hello",
      version: "1.2.3",
    });
  });
});
