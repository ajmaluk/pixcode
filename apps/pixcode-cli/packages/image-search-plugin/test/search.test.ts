import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { searchImages } from "../src/lib/search.js";

describe("image-search", () => {
  it("merges Wikimedia Commons and Openverse results and deduplicates URLs", async () => {
    const fetchMock: typeof globalThis.fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("commons.wikimedia.org")) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                "1": {
                  index: 1,
                  title: "File:Wind Turbine.jpg",
                  imageinfo: [
                    {
                      url: "https://example.org/wind-1.jpg",
                      thumburl: "https://example.org/thumb-1.jpg",
                      width: 1200,
                      height: 800,
                      mime: "image/jpeg",
                      descriptionurl: "https://commons.wikimedia.org/wiki/File:Wind_Turbine.jpg",
                      extmetadata: {
                        Artist: { value: "<b>Alice</b>" },
                        LicenseShortName: { value: "CC BY-SA 4.0" },
                      },
                    },
                  ],
                },
                "2": {
                  index: 2,
                  title: "File:Sample.ogg",
                  imageinfo: [{ url: "https://example.org/sample.ogg", mime: "audio/ogg" }],
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          results: [
            {
              title: "Duplicate turbine",
              url: "https://example.org/wind-1.jpg",
              license: "cc0",
            },
            {
              title: "Offshore wind farm",
              url: "https://example.org/wind-2.png",
              thumbnail: "https://example.org/thumb-2.png",
              width: 1600,
              height: 900,
              creator: "Bob",
              license: "by",
              license_version: "4.0",
              foreign_landing_url: "https://example.org/source-2",
            },
          ],
        }),
        { status: 200 },
      );
    };

    const result = await searchImages({ query: "wind turbine", limit: 4, fetchImpl: fetchMock });
    expect(result.count).toBe(2);
    expect(result.results.map((item) => item.url)).toEqual([
      "https://example.org/wind-1.jpg",
      "https://example.org/wind-2.png",
    ]);
    expect(result.results[0]?.attribution).toBe("Alice");
    expect(result.results[1]?.license).toBe("BY 4.0");
  });

  it("rejects empty search queries cleanly", async () => {
    await expect(searchImages({ query: "   " })).rejects.toThrow("non-empty string");
  });

  it("falls back to Wikimedia results if Openverse fails", async () => {
    const fetchMock: typeof globalThis.fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("commons.wikimedia.org")) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                "1": {
                  index: 1,
                  title: "File:Mountain.jpg",
                  imageinfo: [{ url: "https://example.org/mountain.jpg", mime: "image/jpeg" }],
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response("upstream error", { status: 503 });
    };

    const result = await searchImages({ query: "mountain", limit: 5, fetchImpl: fetchMock });
    expect(result.count).toBe(1);
    expect(result.warnings[0]).toContain("Openverse unavailable: HTTP 503");
  });

  it("serves image_search over MCP stdio JSON-RPC", async () => {
    const serverPath = resolve(import.meta.dirname, "..", "dist", "mcp", "server.js");
    const child = spawn(process.execPath, [serverPath], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    const responses: Record<string, unknown>[] = [];
    let buffer = "";
    const exited = new Promise<void>((resolveDone, rejectDone) => {
      child.once("error", rejectDone);
      child.stdout.on("data", (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          responses.push(JSON.parse(line) as Record<string, unknown>);
          if (responses.length >= 2) resolveDone();
        }
      });
    });

    child.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0.0" },
        },
      }) + "\n",
    );
    child.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        method: "notifications/initialized",
      }) + "\n",
    );
    child.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      }) + "\n",
    );

    await Promise.race([
      exited,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Timed out waiting for MCP stdio response")), 5000),
      ),
    ]);
    child.kill();

    const toolsList = responses.find((msg) => msg.id === 2) as
      | { result?: { tools?: Array<{ name: string }> } }
      | undefined;
    expect(toolsList?.result?.tools?.map((t) => t.name)).toContain("image_search");
  });

  it("exports main() for __pixcode-plugin-host without auto-starting on import", async () => {
    const serverPath = resolve(import.meta.dirname, "..", "dist", "mcp", "server.js");
    const mod = (await import(pathToFileURL(serverPath).href)) as { main?: unknown };
    expect(typeof mod.main).toBe("function");
  });
});
