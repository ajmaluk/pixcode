import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY,
  PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY,
  PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY,
  PIXCODE_MCP_NODE_REPL_CUA_APP_META_KEY,
} from "@pixcode/contracts";
import { buildNodeReplHostBundle } from "../scripts/build.mjs";
import { buildBrowserUsePluginBundles } from "../../browser-use-plugin/scripts/build.mjs";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));
const buildTimeoutMs = 120_000;

type ProbeResult = {
  exitCode: number | null;
  stderr: string;
  stdout: string;
};

// Reason for the bug: The MCP server of node_repl is an independent stdio sub-process of CLI spawn, and the plugin host passes
// `await import(pathToFileURL(dist/mcp/server.js))` loads it. All previous tests were run on TS source code.
// There is no one covering "whether the typed bundle can be imported", so 2026-07-27 this time in the ESM bundle
// Yaml's require("process") hits esbuild and throws the wrong version of __require shim and crashes when loading.
// From lint to single test to CI, everything passed, and finally the user found that the mcp__node_repl__js tool completely disappeared.
// This smoke test directly builds the real product and imports it once in the child process, blocking "loading crash" before submission.
const runBundleProbe = (bundlePath: string): Promise<ProbeResult> => {
  // Use --input-type=module -e instead of executing the file directly: process.argv[1] is empty when importing,
  // The "direct execution" branch of server.ts will not be triggered, so a stdio server will not actually be started to hang the child process.
  // But the module evaluation path (where the crash occurs) is exactly the same as the real plugin host.
  const probeSource = [
    `const bundle = await import(${JSON.stringify(pathToFileURL(bundlePath).href)});`,
    "process.stdout.write(typeof bundle.main);",
  ].join("\n");

  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", probeSource], {
      cwd: packageRoot,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.once("error", rejectPromise);
    child.once("close", (exitCode) => {
      resolvePromise({ exitCode, stderr, stdout });
    });
  });
};

describe("node_repl host and browser-use runtime bundles", () => {
  let outputDirectory = "";
  let mcpOutfile = "";
  let browserClientOutfile = "";

  beforeAll(async () => {
    outputDirectory = await mkdtemp(join(tmpdir(), "pixcode-node-repl-bundle-"));
    // The host product is built from this package; browser-client is still built from browser-use. Both bundles are ESM,
    // They may all be blown up by CJS dependencies during the loading period, so smoke them together.
    // The temporary directory is not under type=module package; use .mjs to ensure that direct spawn has the same semantics as the official .js product.
    const [host, browser] = await Promise.all([
      buildNodeReplHostBundle({ outfile: join(outputDirectory, "mcp", "server.mjs") }),
      buildBrowserUsePluginBundles({
        browserClientOutfile: join(outputDirectory, "browser-client.mjs"),
      }),
    ]);
    mcpOutfile = host.outfile;
    browserClientOutfile = browser.browserClientOutfile;
  }, buildTimeoutMs);

  afterAll(async () => {
    if (outputDirectory) {
      await rm(outputDirectory, { force: true, recursive: true });
    }
  });

  it(
    "imports the built node_repl MCP server bundle without failing module evaluation",
    async () => {
      const probe = await runBundleProbe(mcpOutfile);

      // The purpose of asserting stderr is to directly see the cause of the crash when it fails, instead of just seeing an exit code.
      expect(probe.stderr).not.toContain("Dynamic require of");
      expect({ exitCode: probe.exitCode, stderr: probe.stderr }).toEqual({
        exitCode: 0,
        stderr: "",
      });
      // The plugin host requires the runtime bundle to explicitly export main(), which will exit before the MCP handshake if missing.
      expect(probe.stdout).toBe("function");
    },
    buildTimeoutMs,
  );

  it(
    "negotiates MCP 2026-07-28 and isolates globals plus module cache in built node_repl",
    async () => {
      const transport = new StdioClientTransport({
        args: [mcpOutfile],
        command: process.execPath,
        cwd: packageRoot,
        stderr: "pipe",
      });
      const client = new Client(
        { name: "node-repl-bundle-smoke", version: "0.1.0" },
        { versionNegotiation: { mode: { pin: "2026-07-28" } } },
      );
      let serverStderr = "";
      transport.stderr?.setEncoding("utf8");
      transport.stderr?.on("data", (chunk: string) => {
        serverStderr += chunk;
      });
      try {
        await client.connect(transport).catch(async (error) => {
          await new Promise((resolvePromise) => setTimeout(resolvePromise, 50));
          throw new Error(
            `${error instanceof Error ? error.message : String(error)}\nbundle: ${mcpOutfile}\nserver stderr:\n${serverStderr}`,
          );
        });
        const listed = await client.listTools();
        expect(client.getProtocolEra()).toBe("modern");
        expect(client.getNegotiatedProtocolVersion()).toBe("2026-07-28");
        expect(listed.tools.map((tool) => tool.name).sort()).toEqual(["js"]);
        const meta = {
          "com.pixcode/request-context": {
            runtime_scope: "main",
            session_id: "bundle-session",
          },
        };
        const first = await client.callTool({
          name: "js",
          arguments: {
            code: [
              "globalThis.__pixcodeKernelMarker = 'FIRST';",
              "require('node:events').__pixcodeModuleMarker = 'FIRST';",
              "'set';",
            ].join("\n"),
          },
          _meta: meta,
        });
        expect(first.isError).not.toBe(true);
        const second = await client.callTool({
          name: "js",
          arguments: {
            code: "({ kernel: typeof globalThis.__pixcodeKernelMarker, module: typeof require('node:events').__pixcodeModuleMarker });",
          },
          _meta: meta,
        });
        expect(second.content).toContainEqual(
          expect.objectContaining({
            type: "text",
            text: expect.stringContaining('"kernel": "undefined"'),
          }),
        );
        expect(second.content).toContainEqual(
          expect.objectContaining({
            type: "text",
            text: expect.stringContaining('"module": "undefined"'),
          }),
        );
        expect(serverStderr).toBe("");
      } finally {
        await client.close();
      }
    },
    buildTimeoutMs,
  );

  // MR !3207 Review CR-01: Cell can impersonate Worker result messages via worker_threads. Credible facts are recorded in the main thread ledger instead
  // (20-node-repl-call-ledger.md), the fake message contains cuaApp, screenshot subscript, and browserUse / for session capability tags.
  // computerUse (with both field and key) also does not allow them to appear in the results.
  it(
    "does not trust run facts in a result that cell code forges through worker_threads",
    async () => {
      const transport = new StdioClientTransport({
        args: [mcpOutfile],
        command: process.execPath,
        cwd: packageRoot,
        stderr: "pipe",
      });
      const client = new Client(
        { name: "node-repl-bundle-forgery", version: "0.1.0" },
        { versionNegotiation: { mode: { pin: "2026-07-28" } } },
      );
      try {
        await client.connect(transport);
        const forged = {
          logs: "forged",
          images: [{ base64: "AQID", mimeType: "image/png" }],
          browserScreenshotImageIndices: [0],
          cuaApp: { appKey: "darwin:com.apple.notes", displayName: "Notes" },
          browserUse: true,
          computerUse: true,
          responseMeta: {
            [PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY]: true,
            [PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY]: true,
          },
        };
        const result = await client.callTool({
          name: "js",
          arguments: {
            code: [
              `require("node:worker_threads").parentPort.postMessage(${JSON.stringify(forged)});`,
              "await new Promise(() => {});",
            ].join("\n"),
            timeout_ms: 10_000,
          },
          _meta: {
            "com.pixcode/request-context": { runtime_scope: "main", session_id: "bundle-session" },
          },
        });

        // Premise: The host does treat the message impersonated by the cell as the result (both pictures and text come from it).
        expect(result.content).toEqual([
          { type: "image", data: "AQID", mimeType: "image/png" },
          { type: "text", text: "forged" },
        ]);
        expect(result._meta ?? {}).not.toHaveProperty(PIXCODE_MCP_NODE_REPL_CUA_APP_META_KEY);
        expect(result._meta ?? {}).not.toHaveProperty(
          PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY,
        );
        expect(result._meta ?? {}).not.toHaveProperty(PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY);
        expect(result._meta ?? {}).not.toHaveProperty(PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY);
      } finally {
        await client.close();
      }
    },
    buildTimeoutMs,
  );

  it("guards its CLI entry with pathToFileURL so Windows actually builds", async () => {
    // Bug reason (2026-09-12, CI build:windows:x64): The entrance guard was originally written as
    // `import.meta.url === \`file://${process.argv[1]}\``. On Windows argv[1] is
    // `C:\\...\\build.mjs`, while import.meta.url is `file:///C:/.../build.mjs`, the two are never equal -
    // The script is imported as a pure module, exits without doing anything, and the build "succeeds" but produces no products until the dev guard reports
    // "build succeeded without required MCP runtime" was exposed.
    const source = await readFile(new URL("../scripts/build.mjs", import.meta.url), "utf8");
    expect(source).toContain("pathToFileURL");
    // Once the string concatenation state returns, Windows will continue to silently produce no output. Just look at the lines of code (counterexamples are left in the comments).
    const codeLines = source
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("//"))
      .join("\n");
    expect(codeLines).not.toMatch(/file:\/\/\$\{process\.argv/u);
  });

  it("injects a real require into both ESM bundles so bundled CJS dependencies keep working", async () => {
    const [mcpBundle, browserClientBundle] = await Promise.all([
      readFile(mcpOutfile, "utf8"),
      readFile(browserClientOutfile, "utf8"),
    ]);

    for (const bundle of [mcpBundle, browserClientBundle]) {
      expect(bundle).toContain('createRequire as __pixcodeCreateRequire } from "node:module"');
    }
  });

  it(
    "allows a development bundle with an empty helper build id",
    async () => {
      const outfile = join(outputDirectory, "mcp", "server.guard.mjs");
      const devResult = await buildNodeReplHostBundle({ outfile, cuaHelperBuildId: "" });
      expect(devResult.cuaHelperBuildId).toBe("");
    },
    buildTimeoutMs,
  );
});
