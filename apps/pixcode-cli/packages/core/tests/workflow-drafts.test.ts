import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WORKFLOW_DRAFTS_DIR } from "@pixcode/contracts";
import {
  WORKFLOW_DRAFT_FALLBACK_SLUG,
  resolveWorkflowDraftName,
  workflowDraftSlug,
  writeWorkflowDraft,
} from "../src/tool/handlers/workflow-drafts.js";

// docs/dynamic-workflow/launch.md「Script files」→「The drafts directory」.
// The key here is that the file to be edited next by the model is really there, has a predictable name, and the entire path does not collapse when it cannot be written.

describe("writeWorkflowDraft", () => {
  let cwd: string;

  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), "dwf-drafts-"));
  });

  afterEach(() => {
    rmSync(cwd, { force: true, recursive: true });
  });

  function draftsDir(): string {
    return join(cwd, WORKFLOW_DRAFTS_DIR);
  }

  it("Falling in .pixcode/workflow-drafts/<slug>.dwf.ts, the content is byte by byte", async () => {
    const source = 'phase("Check");\nreturn 1;\n';
    const written = await writeWorkflowDraft({ cwd, name: "pr-review", source });
    expect(written?.path).toBe(join(draftsDir(), "pr-review.dwf.ts"));
    expect(readFileSync(written!.path, "utf8")).toBe(source);
  });

  it("The same name will not be overwritten, press -2, -3 to defer: the draft will never be erased behind the model", async () => {
    const first = await writeWorkflowDraft({ cwd, name: "nightly", source: "a" });
    const second = await writeWorkflowDraft({ cwd, name: "nightly", source: "b" });
    const third = await writeWorkflowDraft({ cwd, name: "nightly", source: "c" });
    expect(first?.path).toBe(join(draftsDir(), "nightly.dwf.ts"));
    expect(second?.path).toBe(join(draftsDir(), "nightly-2.dwf.ts"));
    expect(third?.path).toBe(join(draftsDir(), "nightly-3.dwf.ts"));
    // The first content was untouched by the next two submissions.
    expect(readFileSync(first!.path, "utf8")).toBe("a");
  });

  it("The Chinese name becomes the file name as it is; when there are no usable characters in the name, it becomes a vague word.", async () => {
    const written = await writeWorkflowDraft({ cwd, name: "pre-release check", source: "return 1;" });
    expect(written?.path).toBe(join(draftsDir(), "pre-release-check.dwf.ts"));
    const empty = await writeWorkflowDraft({ cwd, name: "???", source: "return 1;" });
    expect(empty?.path).toBe(join(draftsDir(), `${WORKFLOW_DRAFT_FALLBACK_SLUG}.dwf.ts`));
  });

  it("If there is no name, the name of the first stage of the script will be used. If there is no stage, then the name will be used.", () => {
    const graph = {
      phases: [
        { id: "phase#1", name: "check the changed files" },
        { id: "phase#2", name: "summarize" },
      ],
    };
    expect(resolveWorkflowDraftName(undefined, graph)).toBe("check the changed files");
    expect(resolveWorkflowDraftName("   ", graph)).toBe("check the changed files");
    expect(resolveWorkflowDraftName("PR review", graph)).toBe("PR review");
    expect(resolveWorkflowDraftName(undefined, { phases: [{ id: "unphased" }] })).toBe(
      WORKFLOW_DRAFT_FALLBACK_SLUG,
    );
    expect(resolveWorkflowDraftName(undefined, undefined)).toBe(WORKFLOW_DRAFT_FALLBACK_SLUG);
  });

  it("The slug only retains the character set of the saved name, up to 64, and will not be a pure point", () => {
    expect(workflowDraftSlug("PR review #12")).toBe("PR-review-12");
    expect(workflowDraftSlug("a/../b")).toBe("a..b");
    // Unicode names are retained as they are: the file systems of the three platforms all accept Unicode file names, and most real run names on disk contain non-ASCII text.
    expect(workflowDraftSlug("代码评审")).toBe("代码评审");
    expect(workflowDraftSlug("  评审: PR #12  ")).toBe("评审-PR-12");
    expect(workflowDraftSlug("-.-")).toBe(WORKFLOW_DRAFT_FALLBACK_SLUG);
    // Truncate by code point: Will not cut a word into half surrogate pairs.
    expect(Array.from(workflowDraftSlug("字".repeat(80)))).toHaveLength(64);
    expect(workflowDraftSlug("..")).toBe(WORKFLOW_DRAFT_FALLBACK_SLUG);
    expect(workflowDraftSlug("x".repeat(80))).toHaveLength(64);
  });

  it("The directory comes with .gitignore: *, which is only written once and will not be touched again after the user changes it.", async () => {
    await writeWorkflowDraft({ cwd, name: "one", source: "a" });
    const gitignore = join(draftsDir(), ".gitignore");
    expect(readFileSync(gitignore, "utf8")).toBe("*\n");

    writeFileSync(gitignore, "# mine\n*\n", "utf8");
    await writeWorkflowDraft({ cwd, name: "two", source: "b" });
    expect(readFileSync(gitignore, "utf8")).toBe("# mine\n*\n");
  });

  it("When it cannot be written, it returns undefined instead of throwing: the caller returns the old copy and the tool call is completed as usual.", async () => {
    // `.pixcode` is a normal file → mkdir reports ENOTDIR. Read-only directories do not exist under /root on some platforms.
    // This one holds true on all three platforms.
    writeFileSync(join(cwd, ".pixcode"), "not a directory", "utf8");
    await expect(
      writeWorkflowDraft({ cwd, name: "x", source: "return 1;" }),
    ).resolves.toBeUndefined();
  });

  it("Nothing is written when the host has no concept of a working directory", async () => {
    await expect(
      writeWorkflowDraft({ cwd: undefined, name: "x", source: "return 1;" }),
    ).resolves.toBeUndefined();
    expect(readdirSync(cwd)).toEqual([]);
  });
});
