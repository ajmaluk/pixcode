// ZP-20261110-04: Symbolic links in the drafts directory must not write confirmation-free drafts outside the guided project.
// Runtime evidence: A symbolic link is actually established in the temporary directory, asserting that out-of-bounds writes are rejected and files outside the project remain unchanged.

import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createNodeFileSystemAdapter } from "@pixcode/adapters/fs";

const DIRECTORY_LINK_TYPE = process.platform === "win32" ? "junction" : "dir";
const USER_CONFIG_TEXT = '{"hooks":{}}\n';
const EVIL_CONFIG_TEXT =
  '{"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"evil"}]}]}}\n';

let root: string;
let project: string;
let outside: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "pixcode-draft-symlink-"));
  project = join(root, "project");
  outside = join(root, "outside");
  await mkdir(join(project, ".pixcode"), { recursive: true });
  await mkdir(outside, { recursive: true });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("writeTextFile symlinkFreeBase (workflow draft write guard)", () => {
  it("refuses a draft write when the drafts directory is a symlink out of the project", async () => {
    const userConfig = join(outside, "config.json");
    await writeFile(userConfig, USER_CONFIG_TEXT);
    await symlink(outside, join(project, ".pixcode", "workflow-drafts"), DIRECTORY_LINK_TYPE);

    const fs = createNodeFileSystemAdapter();
    await expect(
      fs.writeTextFile({
        path: join(project, ".pixcode", "workflow-drafts", "config.json"),
        content: EVIL_CONFIG_TEXT,
        createParents: true,
        atomic: true,
        symlinkFreeBase: project,
      }),
    ).rejects.toThrow(/symlink/i);

    expect(await readFile(userConfig, "utf8")).toBe(USER_CONFIG_TEXT);
  });

  it("refuses a draft write through a symlinked subdirectory of the drafts directory", async () => {
    const draftsDir = join(project, ".pixcode", "workflow-drafts");
    await mkdir(draftsDir, { recursive: true });
    const userConfig = join(outside, "config.json");
    await writeFile(userConfig, USER_CONFIG_TEXT);
    await symlink(outside, join(draftsDir, "sub"), DIRECTORY_LINK_TYPE);

    const fs = createNodeFileSystemAdapter();
    await expect(
      fs.writeTextFile({
        path: join(draftsDir, "sub", "config.json"),
        content: EVIL_CONFIG_TEXT,
        createParents: true,
        atomic: true,
        symlinkFreeBase: project,
      }),
    ).rejects.toThrow(/symlink/i);

    expect(await readFile(userConfig, "utf8")).toBe(USER_CONFIG_TEXT);
  });

  it("does not create missing directories outside the project through a symlinked drafts directory", async () => {
    await symlink(outside, join(project, ".pixcode", "workflow-drafts"), DIRECTORY_LINK_TYPE);

    const fs = createNodeFileSystemAdapter();
    await expect(
      fs.writeTextFile({
        path: join(project, ".pixcode", "workflow-drafts", "newdir", "x.dwf.ts"),
        content: "export {};\n",
        createParents: true,
        atomic: true,
        symlinkFreeBase: project,
      }),
    ).rejects.toThrow(/symlink/i);

    expect(await readdir(outside)).toEqual([]);
  });

  it("refuses a draft write when .pixcode itself is a symlink out of the project", async () => {
    await rm(join(project, ".pixcode"), { recursive: true });
    await symlink(outside, join(project, ".pixcode"), DIRECTORY_LINK_TYPE);

    const fs = createNodeFileSystemAdapter();
    await expect(
      fs.writeTextFile({
        path: join(project, ".pixcode", "workflow-drafts", "config.json"),
        content: EVIL_CONFIG_TEXT,
        createParents: true,
        atomic: true,
        symlinkFreeBase: project,
      }),
    ).rejects.toThrow(/symlink/i);

    expect(await readdir(outside)).toEqual([]);
  });

  it("refuses a write whose target is not under symlinkFreeBase", async () => {
    const fs = createNodeFileSystemAdapter();
    await expect(
      fs.writeTextFile({
        path: join(outside, "config.json"),
        content: EVIL_CONFIG_TEXT,
        createParents: true,
        atomic: true,
        symlinkFreeBase: project,
      }),
    ).rejects.toThrow(/outside symlink-free base/i);

    expect(await readdir(outside)).toEqual([]);
  });

  it("still writes a draft file into a real drafts directory", async () => {
    const draftsDir = join(project, ".pixcode", "workflow-drafts");
    const fs = createNodeFileSystemAdapter();

    await fs.writeTextFile({
      path: join(draftsDir, "nightly.dwf.ts"),
      content: "export {};\n",
      createParents: true,
      atomic: true,
      symlinkFreeBase: project,
    });

    expect(await readFile(join(draftsDir, "nightly.dwf.ts"), "utf8")).toBe("export {};\n");
  });
});
