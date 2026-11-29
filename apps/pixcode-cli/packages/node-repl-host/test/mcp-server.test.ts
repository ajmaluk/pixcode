import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY,
  PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY,
  PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY,
  PIXCODE_MCP_NODE_REPL_CUA_APP_META_KEY,
} from "@pixcode/contracts";
import { CUA_APP_ASSOCIATIONS_META_KEY } from "@pixcode/pixcode-cua/host-display-contract";
import {
  captureComputerUseRuntimeFromEnvironment,
  createInProcessNodeReplExecutor,
  createNodeReplMcpRuntime,
  main,
  type NodeReplMcpRuntime,
} from "../src/server.js";
import { toMcpRunResult } from "../src/result.js";
import type { NodeReplCallFacts } from "../src/call-ledger/contract.js";

/** Credible facts recorded in the main thread's ledger (20-node-repl-call-ledger.md "Result Assembly"). */
function ledgerFacts(facts: Partial<NodeReplCallFacts> = {}): NodeReplCallFacts {
  return { cuaApps: [], browserScreenshots: [], browserUse: false, computerUse: false, ...facts };
}
import {
  NODE_REPL_DEFAULT_TIMEOUT_MS,
  NODE_REPL_SERVER_INSTRUCTIONS,
  JS_TOOL_DESCRIPTION,
} from "../src/tool-contract.js";

describe("node_repl MCP server", () => {
  const packageVersion = (
    JSON.parse(readFileSync(resolve(import.meta.dirname, "../package.json"), "utf8")) as {
      version: string;
    }
  ).version;
  let client: Client;
  let runtime: NodeReplMcpRuntime;

  const requestMeta = (
    sessionId: string,
    runtimeScope: "main" | "subagent" = "main",
    turnId = "turn-1",
  ) => ({
    "com.pixcode/request-context": {
      runtime_scope: runtimeScope,
      session_id: sessionId,
      turn_id: turnId,
    },
  });

  beforeEach(async () => {
    runtime = createNodeReplMcpRuntime({ executeJs: createInProcessNodeReplExecutor() });
    client = new Client({ name: "node-repl-test", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await runtime.server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    runtime.dispose();
  });

  it("exports the main entrypoint required by the packaged plugin host", () => {
    expect(main).toBeTypeOf("function");
    expect(client.getServerVersion()).toEqual({
      name: "node_repl",
      version: packageVersion,
    });
  });

  it("captures Computer Use credentials before the plugin host restores its environment", async () => {
    const capturedRuntime = captureComputerUseRuntimeFromEnvironment({
      PIXCODE_CUA_PERMISSION_BROKER_SOCKET: "/tmp/deferred-cua.sock",
      PIXCODE_CUA_PERMISSION_BROKER_TOKEN: "deferred-cua-token",
    });
    expect(capturedRuntime).toBeDefined();

    let forwardedBroker: unknown;
    const deferredRuntime = createNodeReplMcpRuntime({
      cuaRuntime: capturedRuntime,
      executeJs: async (input) => {
        forwardedBroker = input.cuaBroker;
        return { logs: "", result: "ok" };
      },
    });
    const deferredClient = new Client({ name: "deferred-cua-test", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await deferredRuntime.server.connect(serverTransport);
    await deferredClient.connect(clientTransport);

    try {
      await deferredClient.callTool({
        name: "js",
        arguments: { code: "1", title: "verify the Computer Use bridge" },
        _meta: requestMeta("deferred-cua-session"),
      });
      expect(forwardedBroker).toMatchObject({
        socketPath: expect.any(String),
        token: expect.any(String),
      });
    } finally {
      await deferredClient.close();
      deferredRuntime.dispose();
    }
  });

  it("requires user-facing titles in the model schema while preserving legacy runtime input", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(["js"]);

    const js = tools.find((tool) => tool.name === "js");
    expect(js?.inputSchema).toMatchObject({
      additionalProperties: false,
      required: ["code", "title"],
      type: "object",
    });
    expect(Object.keys(js?.inputSchema.properties ?? {}).sort()).toEqual([
      "code",
      "timeout_ms",
      "title",
    ]);
    expect(js?.inputSchema.properties?.code).toMatchObject({
      description: "JavaScript code to execute in the Node REPL session",
    });
    expect(js?.inputSchema.properties?.timeout_ms).toMatchObject({
      description: expect.stringContaining(
        "You MUST provide this when the code is expected to run longer than 30000 ms",
      ),
    });
    expect(js?.description).toContain("required `title`");
    expect(NODE_REPL_DEFAULT_TIMEOUT_MS).toBe(60_000);
    expect(NODE_REPL_SERVER_INSTRUCTIONS).toContain("default to a 60000 ms timeout");
    expect(js?.description).toContain("after 60000 ms");
    expect(js?.description).toContain(
      "you MUST set `timeout_ms` to at least the estimated total runtime plus 15000 ms",
    );
    expect(js?.description).not.toContain("after 30000 ms");

    const legacyCall = await client.callTool({
      name: "js",
      arguments: { code: '"legacy";' },
    });
    expect(legacyCall.isError).not.toBe(true);
    expect(legacyCall.content).toContainEqual(
      expect.objectContaining({ type: "text", text: "=> legacy" }),
    );
  });

  it("states node_repl is unsandboxed while forbidding non-skill work", async () => {
    const { tools } = await client.listTools();
    const js = tools.find((tool) => tool.name === "js");

    for (const text of [NODE_REPL_SERVER_INSTRUCTIONS, js?.description ?? ""]) {
      expect(text).toMatch(/^Browser Use and Computer Use only\./);
      expect(text).toContain("runs unsandboxed with the PixCode agent's privileges");
      expect(text).toContain("skips Bash's dangerous-command approval");
      expect(text).toContain("never use it for shell, file, package inspection, or data processing work");
      expect(text).not.toContain("start processes");
      expect(text).not.toContain("Import only");
      expect(text).not.toContain("bare package specifiers");
      expect(text).not.toContain("by absolute `file://` URL");
    }
  });

  it("keeps Browser Use and Computer Use usage rules in their skills", () => {
    expect(JS_TOOL_DESCRIPTION).toContain("`nodeRepl.write(value)`");
    expect(JS_TOOL_DESCRIPTION).toContain("`await nodeRepl.emitImage(imageLike)`");
    expect(JS_TOOL_DESCRIPTION).toContain(
      "Bootstrap the requested official capability in every call.",
    );
    for (const text of [NODE_REPL_SERVER_INSTRUCTIONS, JS_TOOL_DESCRIPTION]) {
      for (const skillRule of [
        "get_app_state",
        "state_id",
        "state.text",
        "console.log",
        "action_sent",
        "screenshot_display",
        "raster",
        "same cell",
        "earlier call",
        "BrowserControl",
        "nodeRepl.cwd",
        "setResponseMeta",
        "open_application",
      ]) {
        expect(text).not.toContain(skillRule);
      }
    }
  });

  it("creates a fresh kernel for every js call", async () => {
    const first = await client.callTool({
      name: "js",
      arguments: {
        code: "globalThis.counter = 41; counter;",
        title: "initialization count",
      },
      _meta: requestMeta("session-1"),
    });
    expect(first.content).toContainEqual(expect.objectContaining({ type: "text", text: "=> 41" }));

    const second = await client.callTool({
      name: "js",
      arguments: {
        code: "({ counterType: typeof globalThis.counter, session: nodeRepl.requestMeta.session_id });",
      },
      _meta: requestMeta("session-1", "main", "turn-2"),
    });
    expect(second.content).toContainEqual(
      expect.objectContaining({
        type: "text",
        text: expect.stringContaining('"counterType": "undefined"'),
      }),
    );
    expect(second.content).toContainEqual(
      expect.objectContaining({
        type: "text",
        text: expect.stringContaining('"session": "session-1"'),
      }),
    );
  });

  it("exposes js as the only node_repl tool and rejects the two retired ones", async () => {
    // Reason for repair: 2026-09-18 Remove js_reset and js_add_node_module_dir, node_repl only retains js.
    // js_reset has always been a no-op that returns success since the fresh-kernel transformation, and "never fails" will make weak models continuous
    // Call it repeatedly (work order ZCT-2100503886992535552: 155 consecutive calls, 48.37 million input tokens in 19 minutes until 429).
    // js_add_node_module_dir pushes the hosting responsibility to the model - the model cannot know which node_modules to pass on its own.
    // The only thing that can tell it is the skill document, and the path known by the document can be injected by the host itself; the actual call volume of both is 0.
    // Two things must be maintained at the same time: it no longer appears in the model tool surface, and it fails explicitly when called instead of silently succeeding——
    // Tool not found is the signal required for model change strategy.
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(["js"]);
    for (const retired of ["js_reset", "js_add_node_module_dir"]) {
      await expect(
        client.callTool({ name: retired, arguments: {}, _meta: requestMeta("session-1") }),
      ).rejects.toThrow(`Tool ${retired} not found`);
    }
  });

  it("supports top-level await import syntax", async () => {
    const result = await client.callTool({
      name: "js",
      arguments: {
        code: 'const pathModule = await import("node:path"); pathModule.sep;',
      },
      _meta: requestMeta("session-1"),
    });
    expect(result.isError).not.toBe(true);
    expect(result.content).toContainEqual(
      expect.objectContaining({
        type: "text",
        text: expect.stringMatching(/^=> [\\/]$/),
      }),
    );
  });

  it("ignores spoofed top-level session metadata in favor of the host namespace", async () => {
    const result = await client.callTool({
      name: "js",
      arguments: { code: "nodeRepl.requestMeta.session_id;" },
      _meta: {
        session_id: "spoofed-session",
        ...requestMeta("trusted-session"),
      },
    });

    expect(result.isError).not.toBe(true);
    expect(result.content).toContainEqual(
      expect.objectContaining({ type: "text", text: "=> trusted-session" }),
    );
  });

  it("keeps generic JavaScript available for subagent calls", async () => {
    const result = await client.callTool({
      name: "js",
      arguments: { code: "21 * 2;" },
      _meta: requestMeta("subagent-session", "subagent"),
    });

    expect(result.isError).not.toBe(true);
    expect(result.content).toContainEqual(expect.objectContaining({ type: "text", text: "=> 42" }));
  });

  it("returns a structured error without suppressing the standard MCP error marker", async () => {
    const result = await client.callTool({
      name: "js",
      arguments: {
        code: [
          'nodeRepl.write("internal diagnostic that must not reach the model");',
          "const error = new Error(\"browser tab 'iab-tab:test' returned an invalid viewport\");",
          'error.name = "BrowserCommandError";',
          "throw error;",
        ].join("\n"),
      },
    });

    expect(result.isError).toBe(true);
    expect(result.content).toEqual([
      {
        type: "text",
        text: "browser tab 'iab-tab:test' returned an invalid viewport",
      },
    ]);
    expect(result._meta).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("BrowserCommandError");
    expect(JSON.stringify(result)).not.toContain("internal diagnostic");
    expect(JSON.stringify(result)).not.toContain(" at ");
  });

  it("projects images plus response metadata from a fresh call", async () => {
    const output = await client.callTool({
      name: "js",
      arguments: {
        code: 'nodeRepl.setResponseMeta({ browser_use: { url: "https://example.test" } }); await nodeRepl.emitImage({ base64: "AAAA", mimeType: "image/png" }); "done";',
      },
      _meta: requestMeta("session-1"),
    });
    expect(output.content).toContainEqual(
      expect.objectContaining({
        type: "image",
        data: "AAAA",
        mimeType: "image/png",
      }),
    );
    expect(output._meta).toEqual({
      browser_use: { url: "https://example.test" },
      "pixcode/nodeReplEmittedImage": true,
    });
  });

  it("carries no copy of the Computer Use assets", () => {
    // After the host and the two capability plug-ins are independent, there is only one SDK and documentation for CUA, which belongs to the computer-use plug-in;
    // The host presses PIXCODE_CUA_PLUGIN_ROOT to get it. Before 2026-09-11, browser-use each saved a manual copy.
    // Among them, the API that the document quietly stops before refactoring will be sent to the model through the thorough path.
    for (const relative of [
      "../../browser-use-plugin/scripts/computer-use-client.mjs",
      "../../browser-use-plugin/docs/computer-use.md",
      "../scripts/computer-use-client.mjs",
      "../docs/computer-use.md",
    ]) {
      expect(
        existsSync(resolve(import.meta.dirname, relative)),
        `${relative} must not exist: the canonical copy lives in pixcode-cua-plugin`,
      ).toBe(false);
    }
    expect(
      existsSync(
        resolve(import.meta.dirname, "../../pixcode-cua-plugin/scripts/computer-use-client.mjs"),
      ),
    ).toBe(true);
  });

  it("orders image blocks before the text block so image-first providers keep the raster", () => {
    const result = toMcpRunResult({
      logs: "log line",
      result: "done",
      images: [
        { base64: "AQID", mimeType: "image/png" },
        { base64: "BAUG", mimeType: "image/jpeg" },
      ],
    });

    expect(result.content).toEqual([
      { type: "image", data: "AQID", mimeType: "image/png" },
      { type: "image", data: "BAUG", mimeType: "image/jpeg" },
      { type: "text", text: "log line\n=> done" },
    ]);
  });

  it("drops a byte-identical emitImage duplicate so a redundant call cannot cost the whole frame", () => {
    // Bug reason (2026-09-11 real machine): Model writing
    //   const shot = await app.getScreenshot(); await nodeRepl.emitImage(shot);
    // getScreenshot has already voted for "Picture + Authority" through emitStructuredResult, so there are two pictures in the result,
    // The exact-raster gate denies an entire frame of atoms by "allowing only one final raster per result".
    //
    // The gate cannot be widened (frame_id is bound to pixel coordinates), but the ones that are the same byte by byte are purely redundant and can be discarded.
    // Redundant calls no longer involve entire frames being rejected.
    const authority = JSON.stringify({
      image_ref: { actionable: true, frame_id: "frame-1", height: 2, width: 4 },
    });
    const result = toMcpRunResult({
      structuredResults: [
        {
          content: [
            { type: "image", data: "AQID", mimeType: "image/png" },
            { type: "text", text: authority },
          ],
        },
      ],
      images: [{ base64: "AQID", mimeType: "image/png" }],
    } as never);

    const images = result.content.filter((block) => block.type === "image");
    expect(images).toEqual([{ type: "image", data: "AQID", mimeType: "image/png" }]);
    // The authority must follow the surviving graph - atomic pairs cannot be broken apart by deduplication.
    expect(result.content[0]?.type).toBe("image");
    expect((result.content[1] as { text?: string }).text).toBe(authority);
  });

  it("keeps a different model image so a genuine two-raster result still reaches the gate", () => {
    // Different bytes are not redundant: those are two real rasters, and the decision-making power still belongs to the integrity gate, and the host cannot release it on its behalf.
    const result = toMcpRunResult({
      structuredResults: [{ content: [{ type: "image", data: "AQID", mimeType: "image/png" }] }],
      images: [{ base64: "ZZZZ", mimeType: "image/png" }],
    } as never);

    expect(result.content.filter((block) => block.type === "image")).toHaveLength(2);
  });

  it("flattens an SDK CallToolResult so CUA action-state and image references stay top-level", () => {
    const embedded = {
      content: [
        { type: "text", text: "Clicked Save." },
        {
          type: "text",
          text: JSON.stringify({
            schema_version: "pixcode-cua-action-outcome-v1",
            action_sent: true,
            verification_status: "verified",
            state_available: true,
          }),
        },
        { type: "text", text: '{"image_ref":"frame-1"}' },
      ],
      structuredContent: { action_state: { state_id: "state-2" } },
    };
    const result = toMcpRunResult({
      logs: "",
      result: `=> ${JSON.stringify(embedded)}`,
      images: [{ base64: "AQID", mimeType: "image/png" }],
    });

    expect(result.content).toEqual([
      { type: "image", data: "AQID", mimeType: "image/png" },
      ...embedded.content,
    ]);
    expect(result).toMatchObject({ structuredContent: embedded.structuredContent });
  });

  it("keeps an SDK result authoritative when the model logs its returned value", () => {
    const structured = {
      content: [
        { type: "image", data: "AQID", mimeType: "image/png" },
        { type: "text", text: '{"image_ref":"frame-2"}' },
      ],
      structuredContent: { state_id: "state-2" },
      _meta: { "pixcode-cua": "official" },
    };
    const result = toMcpRunResult({
      logs: `console output\n${JSON.stringify({ content: structured.content })}`,
      result: JSON.stringify({ content: structured.content }),
      structuredResults: [structured],
    });

    expect(result.content).toEqual([
      ...structured.content,
      {
        type: "text",
        text: 'console output\n{"content":[{"type":"image","data":"AQID","mimeType":"image/png"},{"type":"text","text":"{\\"image_ref\\":\\"frame-2\\"}"}]}',
      },
    ]);
    expect(result).toMatchObject({
      structuredContent: structured.structuredContent,
      _meta: structured._meta,
    });
  });

  it("keeps CUA sideband metadata without adding a legacy action text block", () => {
    const result = toMcpRunResult({
      logs: "state_id=s-2\nelements (1):",
      result: undefined,
      structuredResults: [
        {
          content: [],
          _meta: { "pixcode.cua/target-app-display-v1": { pid: 7 } },
        },
      ],
    });

    expect(result.content).toEqual([{ type: "text", text: "state_id=s-2\nelements (1):" }]);
    expect(result._meta).toMatchObject({
      "pixcode.cua/target-app-display-v1": { pid: 7 },
    });
  });

  it("keeps the single text block when no image is emitted", () => {
    expect(toMcpRunResult({ logs: "", result: undefined }).content).toEqual([
      { type: "text", text: "(no output)" },
    ]);
  });

  it("projects browser screenshot indices from the ledger and removes spoofed metadata", () => {
    const screenshot = toMcpRunResult(
      { logs: "", images: [{ base64: "AQID", mimeType: "image/png" }] },
      ledgerFacts({ browserScreenshots: [{ base64: "AQID", mimeType: "image/png" }] }),
    );
    // image now starts at content[0], and the image subscript is the same as the content subscript, no longer offset by +1.
    expect(screenshot.content[0]).toEqual({
      type: "image",
      data: "AQID",
      mimeType: "image/png",
    });
    expect(screenshot._meta).toMatchObject({
      [PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY]: [0],
    });

    const spoofed = toMcpRunResult({
      logs: "",
      images: [{ base64: "BAUG", mimeType: "image/png" }],
      responseMeta: {
        [PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY]: [1],
      },
    });
    expect(spoofed._meta).not.toHaveProperty(PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY);

    // The subscript in the Worker result message can be impersonated by the cell (MR !3207 review CR-01). If there is no screenshot in the ledger, it will not be accepted.
    const forgedRun = toMcpRunResult(
      {
        logs: "",
        images: [{ base64: "BAUG", mimeType: "image/png" }],
        browserScreenshotImageIndices: [0],
      },
      ledgerFacts(),
    );
    expect(forgedRun._meta).not.toHaveProperty(PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY);
  });

  it("maps browser screenshot metadata to final content indices after ordering images", () => {
    const result = toMcpRunResult(
      {
        logs: "cell output",
        structuredResults: [
          {
            content: [
              { type: "text", text: "observation" },
              { type: "image", data: "OTHER", mimeType: "image/png" },
            ],
          },
        ],
        images: [{ base64: "BROWSER", mimeType: "image/png" }],
      },
      ledgerFacts({ browserScreenshots: [{ base64: "BROWSER", mimeType: "image/png" }] }),
    );
    expect(result.content.map((block) => block.type)).toEqual(["image", "image", "text", "text"]);
    expect(result._meta?.[PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY]).toEqual([1]);
  });

  it("projects the CUA app identity recorded in the ledger and drops the sandbox-forgeable key", () => {
    // `nodeRepl.setResponseMeta` / `nodeRepl.emitStructuredResult` are all hung in the sandbox visible to the model
    // globals, so the producer key cannot be trusted when it arrives through these two channels - the model allows the tool card to claim that it has operated
    // Other applications. Trusted facts only come from the identity recorded in the ledger by the main thread CUA broker.
    const trusted = toMcpRunResult(
      {
        logs: "",
        responseMeta: {
          [CUA_APP_ASSOCIATIONS_META_KEY]: {
            schemaVersion: 1,
            primary: { appKey: "darwin:com.apple.systempreferences", displayName: "System Settings" },
          },
        },
      },
      ledgerFacts({ cuaApps: [{ appKey: "darwin:com.apple.notes", displayName: "Notes" }] }),
    );

    expect(trusted._meta).toMatchObject({
      [PIXCODE_MCP_NODE_REPL_CUA_APP_META_KEY]: {
        appKey: "darwin:com.apple.notes",
        displayName: "Notes",
      },
    });
    // The forged producer key must disappear entirely and cannot coexist with the trusted key and then be mistakenly taken by the downstream.
    expect(trusted._meta).not.toHaveProperty(CUA_APP_ASSOCIATIONS_META_KEY);

    // When there is no credible record, sandbox forgery alone will not yield any identity.
    const forgedOnly = toMcpRunResult({
      logs: "",
      responseMeta: {
        [CUA_APP_ASSOCIATIONS_META_KEY]: {
          schemaVersion: 1,
          primary: { appKey: "darwin:com.apple.notes" },
        },
      },
    } as never);
    expect(forgedOnly._meta ?? {}).not.toHaveProperty(PIXCODE_MCP_NODE_REPL_CUA_APP_META_KEY);
    expect(forgedOnly._meta ?? {}).not.toHaveProperty(CUA_APP_ASSOCIATIONS_META_KEY);

    // The cuaApp in the Worker result message can be impersonated by the cell (MR!3207 review CR-01), which is not accepted.
    const forgedRun = toMcpRunResult(
      { logs: "", cuaApp: { appKey: "darwin:com.apple.notes" } },
      ledgerFacts(),
    );
    expect(forgedRun._meta ?? {}).not.toHaveProperty(PIXCODE_MCP_NODE_REPL_CUA_APP_META_KEY);
  });

  // The two keys of the session capability tag are only written according to the ledger (session-features-header.md "Supplementary Rules for BUA/CUA Tags").
  it("writes the runtime-call keys only from the ledger and drops copies the cell writes", () => {
    const forged = {
      [PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY]: true,
      [PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY]: true,
    };
    // Caliber is a real attempt: cell ends with an error also writes.
    const failed = toMcpRunResult(
      { logs: "", error: { name: "Error", message: "boom" } },
      ledgerFacts({ browserUse: true, computerUse: true }),
    );
    expect(failed.isError).toBe(true);
    expect(failed._meta).toMatchObject(forged);

    const browserOnly = toMcpRunResult(
      { logs: "", responseMeta: forged },
      ledgerFacts({ browserUse: true }),
    );
    expect(browserOnly._meta).toMatchObject({ [PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY]: true });
    expect(browserOnly._meta).not.toHaveProperty(PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY);

    // Keys with the same name written in the sandbox channel and fake fields in the Worker result message (MR!3207 review CR-01) will not be accepted.
    for (const run of [
      { logs: "", responseMeta: forged },
      {
        logs: "",
        result: JSON.stringify({ content: [{ type: "text", text: "x" }], _meta: forged }),
      },
      { logs: "", browserUse: true, computerUse: true },
    ]) {
      const result = toMcpRunResult(run as never, ledgerFacts());
      expect(result._meta ?? {}).not.toHaveProperty(PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY);
      expect(result._meta ?? {}).not.toHaveProperty(PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY);
    }
  });

  it("maps screenshot indices to their real content positions when only some images are screenshots", () => {
    const result = toMcpRunResult({
      logs: "",
      images: [
        { base64: "AAAA", mimeType: "image/png" },
        { base64: "BBBB", mimeType: "image/png" },
        { base64: "CCCC", mimeType: "image/png" },
      ],
    }, ledgerFacts({
      browserScreenshots: [
        { base64: "AAAA", mimeType: "image/png" },
        { base64: "CCCC", mimeType: "image/png" },
      ],
    }));

    expect(result._meta).toMatchObject({
      [PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY]: [0, 2],
    });
    // Each declared subscript must really point to the image block in content (out of bounds or pointing to text will cause the original image to be misplaced).
    for (const index of [0, 2]) {
      expect(result.content[index]?.type).toBe("image");
    }
    expect(result.content[1]).toEqual({ type: "image", data: "BBBB", mimeType: "image/png" });
  });

  it("derives screenshot indices from what the browser proxy saw, end to end", async () => {
    // Real MCP server + browser proxy broker + fake upstream browser broker: trusted screenshot subscripts only come from the proxy
    // Screenshot taken by the main thread (20-node-repl-call-ledger.md "Result Assembly").
    const upstreamPath =
      process.platform === "win32"
        ? `\\\\.\\pipe\\pixcode-ledger-e2e-${randomUUID()}`
        : join(tmpdir(), `zle-${randomUUID()}.sock`);
    const upstreamRequests: Array<Record<string, unknown>> = [];
    const upstream = createServer((socket) => {
      let buffer = "";
      socket.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        const newline = buffer.indexOf("\n");
        if (newline < 0) return;
        const request = JSON.parse(buffer.slice(0, newline)) as Record<string, unknown>;
        upstreamRequests.push(request);
        socket.end(
          `${JSON.stringify({
            id: request.id,
            ok: true,
            result: { ok: true, elapsedMs: 1, image: { base64: "AQID", mimeType: "image/png" } },
          })}\n`,
        );
      });
    });
    await new Promise<void>((resolveListen) => upstream.listen(upstreamPath, resolveListen));
    const browserRuntime = createNodeReplMcpRuntime({
      executeJs: createInProcessNodeReplExecutor(),
      browserBrokerUpstream: { socketPath: upstreamPath, token: "u".repeat(64) },
    });
    const browserClient = new Client({ name: "node-repl-ledger-e2e", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await browserRuntime.server.connect(serverTransport);
    await browserClient.connect(clientTransport);
    try {
      const result = await browserClient.callTool({
        name: "js",
        arguments: {
          code: [
            'const bridge = globalThis[Symbol.for("pixcode.node-repl.browser-control-bridge")];',
            'const shot = await bridge.execute("browser-1", 1, { method: "screenshot" });',
            "await nodeRepl.emitImage(shot.image);",
            '"shot";',
          ].join("\n"),
        },
        _meta: requestMeta("ledger-session"),
      });

      expect(result.content).toEqual([
        { type: "image", data: "AQID", mimeType: "image/png" },
        { type: "text", text: "=> shot" },
      ]);
      expect(result._meta).toMatchObject({
        [PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY]: [0],
      });
      // What the upstream receives is the upstream token and the session information from core for this call.
      expect(upstreamRequests).toHaveLength(1);
      expect(upstreamRequests[0]).toMatchObject({
        op: "execute",
        token: "u".repeat(64),
        sessionId: "ledger-session",
        runtimeScope: "main",
        turnId: "turn-1",
      });
    } finally {
      await browserClient.close();
      browserRuntime.dispose();
      await new Promise<void>((resolveClose) => upstream.close(() => resolveClose()));
      if (process.platform !== "win32") await rm(upstreamPath, { force: true });
    }
  });

  it("marks runtime calls that reach the real brokers, end to end, and nothing else", async () => {
    // Real MCP server + two brokers: the upstream browser rejects the command, the CUA runtime throws an error, and the cell also catches the error;
    // The caliber is a real attempt, and the two keys are still written (session-features-header.md "Supplementary Rules for BUA/CUA Tags").
    const upstreamPath =
      process.platform === "win32"
        ? `\\\\.\\pipe\\pixcode-runtime-use-e2e-${randomUUID()}`
        : join(tmpdir(), `zru-${randomUUID()}.sock`);
    const upstream = createServer((socket) => {
      let buffer = "";
      socket.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        const newline = buffer.indexOf("\n");
        if (newline < 0) return;
        const request = JSON.parse(buffer.slice(0, newline)) as { id?: unknown };
        const response = { id: request.id, ok: false, error: "Browser is not connected" };
        socket.end(`${JSON.stringify(response)}\n`);
      });
    });
    await new Promise<void>((resolveListen) => upstream.listen(upstreamPath, resolveListen));
    let cuaExecuted = 0;
    const useRuntime = createNodeReplMcpRuntime({
      executeJs: createInProcessNodeReplExecutor(),
      browserBrokerUpstream: { socketPath: upstreamPath, token: "u".repeat(64) },
      cuaRuntime: {
        execute: async () => {
          cuaExecuted += 1;
          throw new Error("Computer Use Helper is not running");
        },
        closeSession: async () => undefined,
        dispose: async () => undefined,
      },
    });
    const useClient = new Client({ name: "node-repl-runtime-use-e2e", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await useRuntime.server.connect(serverTransport);
    await useClient.connect(clientTransport);
    const forged = JSON.stringify({
      [PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY]: true,
      [PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY]: true,
    });
    // CUA broker requires workspace information. If it is missing, it will be rejected before calling runtime.
    const callMeta = {
      "com.pixcode/request-context": {
        ...requestMeta("runtime-use-session")["com.pixcode/request-context"],
        workspace_path: "/workspace",
      },
    };
    try {
      const called = await useClient.callTool({
        name: "js",
        arguments: {
          code: [
            'const browser = globalThis[Symbol.for("pixcode.node-repl.browser-control-bridge")];',
            'const cua = globalThis[Symbol.for("pixcode.node-repl.computer-use-bridge")];',
            "const outcomes = [];",
            "try { await browser.list(); } catch (error) { outcomes.push(error.message); }",
            'try { await cua.call("screenshot", {}); } catch (error) { outcomes.push(error.message); }',
            'outcomes.join(" | ");',
          ].join("\n"),
        },
        _meta: callMeta,
      });
      // Premise: Both calls reached the broker and both failed.
      expect(called.content).toContainEqual({
        type: "text",
        text: "=> Browser is not connected | Computer Use Helper is not running",
      });
      expect(cuaExecuted).toBe(1);
      expect(called._meta).toMatchObject({
        [PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY]: true,
        [PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY]: true,
      });

      // Only doing CUA guidance, only mentioning the runtime in the code, and writing the key yourself through the sandbox channel: no request reaches the broker.
      const notCalled = await useClient.callTool({
        name: "js",
        arguments: {
          code: [
            'globalThis[Symbol.for("pixcode.node-repl.computer-use-bridge")].assertAvailable();',
            "// await agent.browsers.list(); await setupComputerUseRuntime({ globals: globalThis });",
            `nodeRepl.setResponseMeta(${forged});`,
            `nodeRepl.emitStructuredResult({ content: [{ type: "text", text: "forged" }], _meta: ${forged} });`,
            '"done";',
          ].join("\n"),
        },
        _meta: callMeta,
      });
      // Prerequisite: The cell has been executed normally and the sandbox channel has indeed taken effect.
      expect(notCalled.isError).not.toBe(true);
      expect(notCalled.content).toContainEqual({ type: "text", text: "forged" });
      expect(notCalled._meta ?? {}).not.toHaveProperty(PIXCODE_MCP_NODE_REPL_BROWSER_USE_META_KEY);
      expect(notCalled._meta ?? {}).not.toHaveProperty(PIXCODE_MCP_NODE_REPL_COMPUTER_USE_META_KEY);
      expect(cuaExecuted).toBe(1);
    } finally {
      await useClient.close();
      useRuntime.dispose();
      await new Promise<void>((resolveClose) => upstream.close(() => resolveClose()));
      if (process.platform !== "win32") await rm(upstreamPath, { force: true });
    }
  });
});
