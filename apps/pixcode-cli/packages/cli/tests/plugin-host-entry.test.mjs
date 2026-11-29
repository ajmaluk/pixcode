import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { build } from "esbuild";
import {
  createZodDedupePlugin,
  readZodBuildVersion,
  resolveBuildAliases,
  resolveBuildExternal,
} from "../scripts/build.mjs";

const execFileAsync = promisify(execFile);
const cliRoot = resolve(import.meta.dirname, "..");
const forbiddenEvaluation = "AGENT_ENTRY_EVALUATED";
const processTimeoutMs = 10_000;

for (const minify of [false, true]) {
  test(`plugin host avoids Agent initialization in ${minify ? "desktop" : "Node"} bundles`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "pixcode-plugin-entry-"));
    const outfile = join(directory, "pixcode.cjs");
    const serverPath = join(directory, "server.mjs");
    const blockedModules = new Set([
      resolve(cliRoot, "src/run.ts"),
      resolve(cliRoot, "src/provider-runtime-env.ts"),
      resolve(cliRoot, "../core/dist/runtime.js"),
      resolve(cliRoot, "../contracts/dist/index.js"),
      resolve(cliRoot, "../../../../packages/shared/src/index.ts"),
    ]);

    try {
      await writeFile(
        serverPath,
        `const socketVisibleAtImport = process.env.PIXCODE_CUA_PERMISSION_BROKER_SOCKET !== undefined;
const processTitleAtImport = process.title;
export async function main() {
  process.stdout.write(JSON.stringify({
    processTitleAtImport,
    processTitle: process.title,
    args: process.argv.slice(2),
    nodeEnvRemoved: process.env.NODE_ENV === undefined,
    socketVisibleAtImport,
    socketVisibleAtMain: process.env.PIXCODE_CUA_PERMISSION_BROKER_SOCKET !== undefined,
    tokenVisibleAtMain: process.env.PIXCODE_CUA_PERMISSION_BROKER_TOKEN !== undefined,
  }));
}`,
      );
      await build({
        alias: resolveBuildAliases(),
        bundle: true,
        entryPoints: [join(cliRoot, "src/main.ts")],
        external: resolveBuildExternal(),
        format: "cjs",
        keepNames: minify,
        minify,
        metafile: true,
        outfile,
        platform: "node",
        target: "node22",
        plugins: [
          createZodDedupePlugin({ expectedV4Version: await readZodBuildVersion() }),
          {
            name: "reject-agent-initialization",
            setup(builder) {
              builder.onLoad({ filter: /\.[jt]s$/ }, async ({ path }) => {
                if (!blockedModules.has(path)) return undefined;
                // The regression blocks module evaluation rather than just looking at package size; the build still retains the code required by the normal CLI.
                return {
                  contents: `throw new Error(${JSON.stringify(forbiddenEvaluation)});\n${await readFile(path, "utf8")}`,
                  loader: path.endsWith(".ts") ? "ts" : "js",
                };
              });
            },
          },
        ],
      });

      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [outfile, "__pixcode-plugin-host", serverPath, "--prompt", "plugin argument"],
        {
          env: { ...process.env, NODE_ENV: "untrusted", PIXCODE_PLUGIN_ID: "" },
          timeout: processTimeoutMs,
        },
      );
      assert.equal(stderr, "");
      assert.deepEqual(JSON.parse(stdout), {
        processTitleAtImport: "pixcode-mcp",
        processTitle: "pixcode-mcp",
        args: ["--prompt", "plugin argument"],
        nodeEnvRemoved: true,
        socketVisibleAtImport: false,
        socketVisibleAtMain: false,
        tokenVisibleAtMain: false,
      });

      for (const [pluginId, expectedTitle] of [
        ["documents@pixcode-plugins-official", "pixcode-mcp-documents"],
        [" PixCode-Site@example-marketplace ", "pixcode-mcp-pixcode-site"],
        ["invalid/name@example-marketplace", "pixcode-mcp"],
      ]) {
        const named = await execFileAsync(
          process.execPath,
          [outfile, "__pixcode-plugin-host", serverPath],
          {
            env: { ...process.env, PIXCODE_PLUGIN_ID: pluginId },
            timeout: processTimeoutMs,
          },
        );
        assert.equal(named.stderr, "");
        const payload = JSON.parse(named.stdout);
        assert.equal(payload.processTitleAtImport, expectedTitle);
        assert.equal(payload.processTitle, expectedTitle);
      }

      const brokerSocket = join(directory, "broker.sock");
      const authorizedEnv = {
        ...process.env,
        NODE_ENV: "untrusted",
        PIXCODE_PLUGIN_ID: "computer-use@pixcode-plugins-official",
        PIXCODE_CUA_PERMISSION_BROKER_SOCKET: brokerSocket,
        PIXCODE_CUA_PERMISSION_BROKER_TOKEN: "test-scoped-token",
        PIXCODE_CUA_PLUGIN_AUTHORITY: "test-official-authority",
        // The broker has changed its identity mode (Helper decides the connection based on the peer code signature), and the only credential group left is socket +
        // pluginAuthority; captured credentials only allow starting the shared node_repl host, declared by this tag.
        PIXCODE_CUA_NODE_REPL_HOST: "1",
      };
      const authorized = await execFileAsync(
        process.execPath,
        [outfile, "__pixcode-plugin-host", serverPath, "--permission-broker-socket", brokerSocket],
        { env: authorizedEnv, timeout: processTimeoutMs },
      );
      assert.equal(authorized.stderr, "");
      assert.deepEqual(JSON.parse(authorized.stdout), {
        processTitleAtImport: "pixcode-mcp-computer-use",
        processTitle: "pixcode-mcp-computer-use",
        args: ["--permission-broker-socket", brokerSocket],
        nodeEnvRemoved: true,
        // The socket is sanitized into capture and cannot be read when the plug-in module is evaluated; only the plug-in host is present
        // After confirming that it is a trusted node_repl host, it is restored to env for the broker bridge to read.
        socketVisibleAtImport: false,
        socketVisibleAtMain: true,
        // The token has been removed from the credential group and the host will no longer restore it.
        tokenVisibleAtMain: false,
      });

      // Non-node_repl hosts must be rejected before plug-in import, and product authentication cannot be bypassed by early diversion of the entrance.
      // The old contract compares the socket value on argv, and changes to require host tag in identity mode; the requirement for interception timing remains unchanged.
      await writeFile(serverPath, 'throw new Error("UNAUTHORIZED_PLUGIN_IMPORTED");');
      const { PIXCODE_CUA_NODE_REPL_HOST: _hostMarker, ...unauthorizedEnv } = authorizedEnv;
      await assert.rejects(
        execFileAsync(
          process.execPath,
          [outfile, "__pixcode-plugin-host", serverPath, "--permission-broker-socket", brokerSocket],
          { env: unauthorizedEnv, timeout: processTimeoutMs },
        ),
        (error) =>
          error.stdout === "" &&
          error.stderr.includes("Captured PixCode CUA broker credentials may only launch") &&
          !error.stderr.includes("UNAUTHORIZED_PLUGIN_IMPORTED"),
      );

      // Proof that the probe actually works: Ordinary commands still enter the business branch and trigger the injected evaluation error.
      await assert.rejects(
        execFileAsync(process.execPath, [outfile, "--version"], { timeout: processTimeoutMs }),
        (error) => error.stderr.includes(forbiddenEvaluation),
      );
    } finally {
      await rm(directory, { force: true, recursive: true });
    }
  });
}
