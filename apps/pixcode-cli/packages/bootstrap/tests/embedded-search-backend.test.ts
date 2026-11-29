import { describe, expect, it } from "vitest";
import { resolveDefaultEmbeddedSearchBackend } from "../src/app/embedded-search-backend.js";

describe("resolveDefaultEmbeddedSearchBackend", () => {
  it("uses bundled bfs, ugrep, and ripgrep paths by default", () => {
    expect(
      resolveDefaultEmbeddedSearchBackend({
        env: {
          PIXCODE_BFS_BINARY: "/opt/pixcode/tools/bfs/bfs",
          PIXCODE_RG_BINARY: "/opt/pixcode/tools/ripgrep/rg",
          PIXCODE_UGREP_BINARY: "/opt/pixcode/tools/ugrep/ugrep",
        },
      }),
    ).toEqual({
      kind: "native-binaries",
      findCommand: "/opt/pixcode/tools/bfs/bfs",
      grepCommand: "/opt/pixcode/tools/ugrep/ugrep",
      rgCommand: "/opt/pixcode/tools/ripgrep/rg",
    });
  });

  it("falls back to bfs, ugrep, and rg command names when bundled paths are unavailable", () => {
    expect(resolveDefaultEmbeddedSearchBackend({ env: {} })).toEqual({
      kind: "native-binaries",
      findCommand: "bfs",
      grepCommand: "ugrep",
      rgCommand: "rg",
    });
  });

  it("preserves the explicit internal CLI compatibility override", () => {
    expect(
      resolveDefaultEmbeddedSearchBackend({
        env: { PIXCODE_EMBEDDED_SEARCH_COMMAND: "/tmp/pixcode-test" },
      }),
    ).toEqual({
      kind: "internal-cli",
      command: "/tmp/pixcode-test",
      args: ["__internal-search"],
    });
  });
});
