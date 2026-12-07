import { describe, expect, it } from "vitest";
import { join } from "node:path";
import {
  ensureVisualizationReference,
  resolveVisualizationArtifactPath,
} from "../src/runtime/helpers/gen-ui-output.js";

const ROOT = join("/tmp", "pixcode", "visualizations", "session-hash");

describe("visualization reference fallback", () => {
  it("accepts html artifacts inside the session Gen UI output directory", () => {
    expect(resolveVisualizationArtifactPath(ROOT, join(ROOT, "array.html"))).toBe(
      join(ROOT, "array.html"),
    );
    expect(resolveVisualizationArtifactPath(ROOT, join(ROOT, "nested", "tree.htm"))).toBe(
      join(ROOT, "nested", "tree.htm"),
    );
  });

  it("rejects outside, relative, non-html, and the root itself", () => {
    expect(resolveVisualizationArtifactPath(ROOT, join(ROOT, "..", "array.html"))).toBeUndefined();
    expect(resolveVisualizationArtifactPath(ROOT, "/tmp/array.html")).toBeUndefined();
    expect(resolveVisualizationArtifactPath(ROOT, "array.html")).toBeUndefined();
    expect(resolveVisualizationArtifactPath(ROOT, join(ROOT, "array.txt"))).toBeUndefined();
    expect(resolveVisualizationArtifactPath(ROOT, ROOT)).toBeUndefined();
    expect(resolveVisualizationArtifactPath(ROOT, null)).toBeUndefined();
  });

  it("appends the reference once without disturbing the prose", () => {
    const path = join(ROOT, "array.html");
    expect(ensureVisualizationReference("Arrays store values.", path)).toBe(
      `Arrays store values.\n\n::visualize${JSON.stringify({ path })}`,
    );
    const already = `Arrays store values.\n\n::visualize${JSON.stringify({ path })}`;
    expect(ensureVisualizationReference(already, path)).toBe(already);
    expect(ensureVisualizationReference("", path)).toBe(`::visualize${JSON.stringify({ path })}`);
  });
});
