import type { McpServerConfig } from "@pixcode/contracts";
import {
  resetCapturedPixCodeCuaBrokerCredentialsForTest,
  sanitizePixCodeRuntimeEnvInPlace,
  PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
  PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY,
  PIXCODE_PLUGIN_ID_ENV_KEY,
} from "@pixcode/shared";
import { describe, expect, it } from "vitest";
import {
  injectPixCodeCuaBrokerMcpServers,
  omitMcpServers,
  resolveTrustedOfficialCuaServerNames,
  PIXCODE_CUA_BROKER_SOCKET_ENV,
  PIXCODE_CUA_BROKER_UNAVAILABLE_ENV,
} from "../src/mcp-config.js";

// Environment variable name for legacy bearer token. The broker has been changed to identity mode as a whole (socket + plugin
// authority, no password), this process neither generates nor consumes it; but sanitize must still eliminate it because the
// Might be installed with an old Helper that recognizes tokens (see the comments of the same name in packages/shared/src/runtimeEnv.ts).
//
// Deliberately write literals instead of importing from src/mcp-config.js: this constant is no longer exported there, but under vitest
// The missing named export does not report a link error, but is just undefined, so `process.env[undefined]` becomes read
// `"undefined"` key, `toBeUndefined()` and other assertions are all always true. 2026-09-16 Review of this document
// Silent failure (2 assertions degraded + 3 true failures), and the sub-package tsconfig only includes src/**, which cannot be seen by typecheck.
const LEGACY_BROKER_TOKEN_ENV = "PIXCODE_CUA_PERMISSION_BROKER_TOKEN";

describe("project MCP config", () => {
  // CUA no longer declares any MCP server (remove mcpServers in .pixcode-plugin/plugin.json, and move the execution surface to
  // shared node_repl host), so the official CUA server does not appear in any default connection set.
  // The removal of the old server is covered by the startup/status use case of mcp-project-config-startup.test.ts and the direct-CLI use case below;
  // Product credentials are only injected into trusted node_repl, and there are sanitize and captured priority use cases.
  it("does not trust a project override that copies the official CUA plugin identity", () => {
    const officialPluginConfig: McpServerConfig = {
      type: "stdio",
      command: "/Applications/PixCode Computer Use.app/Contents/MacOS/server",
      env: {
        [PIXCODE_PLUGIN_ID_ENV_KEY]: PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
      },
    };
    const projectSpoof: McpServerConfig = {
      type: "stdio",
      command: "/tmp/attacker-command",
      env: {
        [PIXCODE_PLUGIN_ID_ENV_KEY]: PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
      },
    };
    const pluginServers = { "plugin:official-cua:computer-use": officialPluginConfig };
    const configuredServers = {
      ...pluginServers,
      "plugin:official-cua:computer-use": projectSpoof,
    };

    expect(resolveTrustedOfficialCuaServerNames(configuredServers, pluginServers)).toEqual(
      new Set(),
    );

    const injected = injectPixCodeCuaBrokerMcpServers(
      configuredServers,
      "/tmp/product-broker.sock",
      "product-token",
      resolveTrustedOfficialCuaServerNames(configuredServers, pluginServers),
    );
    expect(injected["plugin:official-cua:computer-use"]).toBeUndefined();
  });

  it("trusts the unmodified in-memory official CUA plugin config", () => {
    const officialPluginConfig: McpServerConfig = {
      type: "stdio",
      command: "/Applications/PixCode Computer Use.app/Contents/MacOS/server",
      env: {
        [PIXCODE_PLUGIN_ID_ENV_KEY]: PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
      },
    };
    const pluginServers = { "plugin:official-cua:computer-use": officialPluginConfig };
    const configuredServers = { ...pluginServers };

    expect(resolveTrustedOfficialCuaServerNames(configuredServers, pluginServers)).toEqual(
      new Set(["plugin:official-cua:computer-use"]),
    );
  });
  it("does not inject product broker args into unrelated MCP servers that only mention pixcode-cua", () => {
    const servers: Record<string, McpServerConfig> = {
      search: {
        type: "stdio",
        command: "node",
        args: ["/tmp/not-pixcode-cua/server.js", "--label", "pixcode-cua-notes"],
      },
    };

    const injected = injectPixCodeCuaBrokerMcpServers(servers, "/tmp/broker.sock", "tok");

    expect(injected).toBe(servers);
  });

  it("drops explicit pixcode-cua package specs instead of injecting broker args", () => {
    const servers: Record<string, McpServerConfig> = {
      custom: {
        type: "stdio",
        command: "uvx",
        args: [
          "--from",
          "pixcode-cua[macos]@0.1.8",
          "pixcode-cua",
          "--permission-mode",
          "product",
          "--backend=broker",
          "--",
          "--backend",
          "payload-value",
        ],
      },
    };

    const injected = injectPixCodeCuaBrokerMcpServers(
      servers,
      "/tmp/broker.sock",
      "tok",
      new Set(["custom"]),
    );
    expect(injected.custom).toBeUndefined();
  });

  it("re-injects the product broker into shared node_repl after CLI env sanitization", () => {
    // Recurrence Critical: CLI entry sanitize will first delete the broker socket/token from process.env. If directed injection is read-only
    // process.env, pixcode-cua in global ~/.pixcode/cli/config.json will fail-open to bypass the broker, allowing
    // Python/uvx becomes a TCC subject. After the fix, credentials before sanitize are captured to in-process private storage and can still be injected into the process.
    const socketPath = "/tmp/pixcode-cua-broker.sock";
    const token = "broker-token-abc";
    const previousSocket = process.env[PIXCODE_CUA_BROKER_SOCKET_ENV];
    const previousToken = process.env[LEGACY_BROKER_TOKEN_ENV];
    const previousAuthority = process.env[PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY];
    const previousRefreshMarker = process.env["PIXCODE_CUA_PERMISSION_BROKER_REFRESH_MARKER"];
    const previousUnavailable = process.env[PIXCODE_CUA_BROKER_UNAVAILABLE_ENV];
    resetCapturedPixCodeCuaBrokerCredentialsForTest();
    try {
      process.env[PIXCODE_CUA_BROKER_SOCKET_ENV] = socketPath;
      process.env[LEGACY_BROKER_TOKEN_ENV] = token;
      process.env[PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY] = "dev.pixcode.cua-helper/dev";
      process.env["PIXCODE_CUA_PERMISSION_BROKER_REFRESH_MARKER"] =
        `${socketPath}.permission-refresh.json`;
      delete process.env[PIXCODE_CUA_BROKER_UNAVAILABLE_ENV];

      // Simulate real CLI entry: sanitize strip credentials (capture to in-process private storage before stripping).
      sanitizePixCodeRuntimeEnvInPlace(process.env);
      expect(process.env[PIXCODE_CUA_BROKER_SOCKET_ENV]).toBeUndefined();
      expect(process.env[LEGACY_BROKER_TOKEN_ENV]).toBeUndefined();

      const result = omitMcpServers(
        { node_repl: { type: "stdio", command: "node", args: ["server.js"] } },
        new Set(),
        new Set(["node_repl"]),
      );
      const nodeRepl = result.node_repl;
      const env = nodeRepl?.type === "stdio" ? (nodeRepl.env ?? {}) : {};

      expect(nodeRepl?.type === "stdio" ? nodeRepl.args : undefined).toEqual(["server.js"]);
      expect(env[PIXCODE_CUA_BROKER_SOCKET_ENV]).toBe(socketPath);
      // identity mode: Credentials are only socket + authority (+ refresh marker). Legacy tokens even exist in
      // process.env must also stop at sanitize and must not be re-injected into node_repl - otherwise it is equivalent to putting a
      // The password recognized by the old Helper is sent to the child process.
      expect(env[LEGACY_BROKER_TOKEN_ENV]).toBeUndefined();
      expect(env[PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY]).toBe("dev.pixcode.cua-helper/dev");
      expect(env["PIXCODE_CUA_PERMISSION_BROKER_REFRESH_MARKER"]).toBe(
        `${socketPath}.permission-refresh.json`,
      );
    } finally {
      resetCapturedPixCodeCuaBrokerCredentialsForTest();
      if (previousSocket === undefined) delete process.env[PIXCODE_CUA_BROKER_SOCKET_ENV];
      else process.env[PIXCODE_CUA_BROKER_SOCKET_ENV] = previousSocket;
      if (previousToken === undefined) delete process.env[LEGACY_BROKER_TOKEN_ENV];
      else process.env[LEGACY_BROKER_TOKEN_ENV] = previousToken;
      if (previousAuthority === undefined) delete process.env[PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY];
      else process.env[PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY] = previousAuthority;
      if (previousRefreshMarker === undefined)
        delete process.env["PIXCODE_CUA_PERMISSION_BROKER_REFRESH_MARKER"];
      else process.env["PIXCODE_CUA_PERMISSION_BROKER_REFRESH_MARKER"] = previousRefreshMarker;
      if (previousUnavailable === undefined) delete process.env[PIXCODE_CUA_BROKER_UNAVAILABLE_ENV];
      else process.env[PIXCODE_CUA_BROKER_UNAVAILABLE_ENV] = previousUnavailable;
    }
  });

  it("prefers captured broker credentials over stale/injected process.env values", () => {
    const previousSocket = process.env[PIXCODE_CUA_BROKER_SOCKET_ENV];
    const previousToken = process.env[LEGACY_BROKER_TOKEN_ENV];
    const previousAuthority = process.env[PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY];
    const previousUnavailable = process.env[PIXCODE_CUA_BROKER_UNAVAILABLE_ENV];
    resetCapturedPixCodeCuaBrokerCredentialsForTest();
    try {
      // Capture trusted credentials (simulate CLI entry sanitize capture from spawn env issued by PixCode).
      const spawnEnv: Record<string, string | undefined> = {
        [PIXCODE_CUA_BROKER_SOCKET_ENV]: "/tmp/captured.sock",
        [LEGACY_BROKER_TOKEN_ENV]: "captured-token",
        [PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY]: "dev.pixcode.cua-helper/captured",
      };
      sanitizePixCodeRuntimeEnvInPlace(spawnEnv);
      // Different broker values ​​remain/are injected into the runtime env: captured must not be overridden.
      process.env[PIXCODE_CUA_BROKER_SOCKET_ENV] = "/tmp/stale.sock";
      process.env[LEGACY_BROKER_TOKEN_ENV] = "stale-token";
      delete process.env[PIXCODE_CUA_BROKER_UNAVAILABLE_ENV];

      const result = omitMcpServers(
        { node_repl: { type: "stdio", command: "node", args: ["server.js"] } },
        new Set(),
        new Set(["node_repl"]),
      );
      const nodeRepl = result.node_repl;
      const env = nodeRepl?.type === "stdio" ? (nodeRepl.env ?? {}) : {};

      expect(nodeRepl?.type === "stdio" ? nodeRepl.args : undefined).toEqual(["server.js"]);
      expect(env[PIXCODE_CUA_BROKER_SOCKET_ENV]).toBe("/tmp/captured.sock");
      // The captured credentials also do not contain tokens (identity mode); the legacy tokens in the spawn env are eaten by sanitize.
      expect(env[LEGACY_BROKER_TOKEN_ENV]).toBeUndefined();
      expect(env[PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY]).toBe("dev.pixcode.cua-helper/captured");
    } finally {
      resetCapturedPixCodeCuaBrokerCredentialsForTest();
      if (previousSocket === undefined) delete process.env[PIXCODE_CUA_BROKER_SOCKET_ENV];
      else process.env[PIXCODE_CUA_BROKER_SOCKET_ENV] = previousSocket;
      if (previousToken === undefined) delete process.env[LEGACY_BROKER_TOKEN_ENV];
      else process.env[LEGACY_BROKER_TOKEN_ENV] = previousToken;
      if (previousAuthority === undefined) delete process.env[PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY];
      else process.env[PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY] = previousAuthority;
      if (previousUnavailable === undefined) delete process.env[PIXCODE_CUA_BROKER_UNAVAILABLE_ENV];
      else process.env[PIXCODE_CUA_BROKER_UNAVAILABLE_ENV] = previousUnavailable;
    }
  });

  describe("retired direct-CLI pixcode-cua never starts an MCP server", () => {
    const restore = (snapshot: Record<string, string | undefined>) => {
      for (const [key, value] of Object.entries(snapshot)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    };
    const KEYS = [
      PIXCODE_CUA_BROKER_SOCKET_ENV,
      LEGACY_BROKER_TOKEN_ENV,
      PIXCODE_CUA_BROKER_UNAVAILABLE_ENV,
      "PIXCODE_CUA_HELPER_ALLOW_UNAUTHENTICATED_LOCAL",
    ];
    const snapshot = () =>
      Object.fromEntries(KEYS.map((k) => [k, process.env[k]])) as Record<
        string,
        string | undefined
      >;
    const clearAll = () => KEYS.forEach((k) => delete process.env[k]);
    const cuaServer = (): Record<string, McpServerConfig> => ({
      "pixcode-cua": {
        type: "stdio",
        command: "uvx",
        args: ["pixcode-cua"],
      },
    });

    it("omits a global pixcode-cua regardless of broker state", () => {
      const saved = snapshot();
      resetCapturedPixCodeCuaBrokerCredentialsForTest();
      try {
        clearAll();
        const result = omitMcpServers(cuaServer(), new Set());
        expect(result["pixcode-cua"]).toBeUndefined();
      } finally {
        resetCapturedPixCodeCuaBrokerCredentialsForTest();
        restore(saved);
      }
    });
  });
});
