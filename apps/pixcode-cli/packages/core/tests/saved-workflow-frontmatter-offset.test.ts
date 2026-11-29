import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  parseSavedWorkflow,
  resolveSavedWorkflow,
  saveSavedWorkflow,
  serializeSavedWorkflow,
} from "../src/tool/handlers/saved-workflows/index.js";

// docs/dynamic-workflow/launch.md "Diagnostics in file lines": Diagnostics should be reported according to **file lines**.
// The compiler looks at the text. The constant that differs between the two sets of line numbers can only be given by the parser - let each call site count it by itself,
// It is the standard origin of "diagnostic line number does not match the file".

describe("parseSavedWorkflow — bodyLineOffset", () => {
  it("Number of lines before body = start tag + YAML + end line", () => {
    const source = serializeSavedWorkflow({ description: "d" }, "return 1;\n");
    const parsed = parseSavedWorkflow(source);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // Header line + `description: d` + end line = 3.
    expect(parsed.bodyLineOffset).toBe(3);
    // The definition of offset is this equation: line n of text = line n of file + offset.
    const fileLines = source.split("\n");
    expect(fileLines[parsed.bodyLineOffset]).toBe("return 1;");
  });

  it("Leading blank lines are also included", () => {
    const source = `\n\n${serializeSavedWorkflow({ description: "d" }, "return 1;\n")}`;
    const parsed = parseSavedWorkflow(source);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.bodyLineOffset).toBe(5);
    expect(source.split("\n")[parsed.bodyLineOffset]).toBe("return 1;");
  });

  it("Multi-line args declarations are also suitable", () => {
    const source = serializeSavedWorkflow(
      { description: "d", args: { pr: { type: "string", required: true } } },
      "const x = 1;\nreturn x;\n",
    );
    const parsed = parseSavedWorkflow(source);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(source.split("\n")[parsed.bodyLineOffset]).toBe("const x = 1;");
    expect(source.split("\n")[parsed.bodyLineOffset + 1]).toBe("return x;");
  });
});

describe("resolveSavedWorkflow — source / bodyLineOffset", () => {
  it("Bring back the original text of the file (which is what the draft copy took) and offset", () => {
    const cwd = mkdtempSync(join(tmpdir(), "dwf-frontmatter-"));
    try {
      const { path } = saveSavedWorkflow({
        cwd,
        name: "nightly",
        meta: { description: "d" },
        script: "return 1;\n",
      });
      const found = resolveSavedWorkflow({ cwd, name: "nightly" });
      expect(found.ok).toBe(true);
      if (!found.ok) return;
      expect(found.path).toBe(path);
      // Original text = metadata block + text, byte by byte; reserializing it will cause the handwritten YAML formatting to drift in the copy.
      expect(found.source).toBe(serializeSavedWorkflow({ description: "d" }, "return 1;\n"));
      expect(found.source.split("\n")[found.bodyLineOffset]).toBe("return 1;");
    } finally {
      rmSync(cwd, { force: true, recursive: true });
    }
  });
});
