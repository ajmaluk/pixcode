// How to write script files in the model (docs/dynamic-workflow/launch.md "Script files").
//
// A pure function is pinned separately because all three model aspects (final state notification, GetWorkflowRun, tool response) must be stated
// **The same** path: whatever the model reads, that will be the `path` for the next `Edit` and `AmendWorkflow`. Relativize
// Once the criteria are lost, the model will edit a file that does not exist, or receive an absolute path that it cannot understand.
//
// All paths are combined with `path.join` / `path.resolve`, so this set of use cases is nailed on POSIX and Windows.
// The same rule (the delimiter and drive letter are given by node:path itself).

import path from "node:path";
import { describe, expect, it } from "vitest";
import { describeWorkflowScriptPath } from "../src/tool/handlers/workflow-script-path.js";

const CWD = path.resolve(path.sep, "repo");

describe("describeWorkflowScriptPath", () => {
  it("Under the working directory: Give the relative path to the workspace (this is the type used in the next Edit of the model)", () => {
    const absolute = path.join(CWD, ".pixcode", "workflow-drafts", "audit.dwf.ts");
    expect(describeWorkflowScriptPath(absolute, CWD)).toBe(
      path.join(".pixcode", "workflow-drafts", "audit.dwf.ts"),
    );
  });

  it("Outside the working directory: Give the absolute path as it is (relative writing will read like there is such a thing in the workspace)", () => {
    const outside = path.resolve(path.sep, "elsewhere", "shared", "audit.dwf.ts");
    expect(describeWorkflowScriptPath(outside, CWD)).toBe(outside);
  });

  it("a sibling directory at the same level also counts as outside: results starting with `..` always fall back to the absolute path", () => {
    const sibling = path.resolve(CWD, "..", "other-repo", "audit.dwf.ts");
    expect(describeWorkflowScriptPath(sibling, CWD)).toBe(sibling);
  });

  it("cwd is absent or empty: cannot be relativized, and the absolute path is given as is", () => {
    const absolute = path.join(CWD, "audit.dwf.ts");
    expect(describeWorkflowScriptPath(absolute, undefined)).toBe(absolute);
    expect(describeWorkflowScriptPath(absolute, "")).toBe(absolute);
  });

  it("The path is exactly equal to the working directory: the empty string is not a file name that can be edited, and the absolute path is returned.", () => {
    expect(describeWorkflowScriptPath(CWD, CWD)).toBe(CWD);
  });

  it("Deeper nested working directories: relative writing starts from the working directory, not from the warehouse root", () => {
    const nested = path.join(CWD, "apps", "cli");
    const absolute = path.join(nested, ".pixcode", "workflow-drafts", "audit.dwf.ts");
    expect(describeWorkflowScriptPath(absolute, nested)).toBe(
      path.join(".pixcode", "workflow-drafts", "audit.dwf.ts"),
    );
    // The same file, a working directory further outside: the relative writing method becomes longer, but the absolute path remains unchanged - journal stores the latter.
    expect(describeWorkflowScriptPath(absolute, CWD)).toBe(
      path.join("apps", "cli", ".pixcode", "workflow-drafts", "audit.dwf.ts"),
    );
  });

  // Windows cross-drive letter: `path.relative` returns the absolute path, and the second criterion of this function returns the original value accordingly.
  // It only makes sense when running on Windows (POSIX's `path.relative` does not recognize drive letters).
  it.runIf(process.platform === "win32")("Windows cross-drive: falls back to the absolute path", () => {
    expect(describeWorkflowScriptPath("D:\\\\drafts\\\\audit.dwf.ts", "C:\\\\repo")).toBe(
      "D:\\\\drafts\\\\audit.dwf.ts",
    );
  });
});
