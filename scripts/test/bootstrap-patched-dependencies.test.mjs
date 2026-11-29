import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  clearHoistedPatchedDependencyTargets,
  resolvePatchedDependencyPackageName,
} from "../bootstrap-patched-dependencies.mjs";

test("Parsing scoped and ordinary patched dependency keys", () => {
  assert.equal(
    resolvePatchedDependencyPackageName("@arms/rum-electron@0.0.3"),
    "@arms/rum-electron",
  );
  assert.equal(resolvePatchedDependencyPackageName("vitest@4.1.7"), "vitest");
});

test("Only clean the hoisted patched dependency target before bootstrap install", async () => {
  const rootDir = await mkdtemp(join(tmpdir(), "pixcode-bootstrap-patch-"));
  try {
    const packageJsonPath = join(rootDir, "package.json");
    await writeFile(
      packageJsonPath,
      JSON.stringify({
        pnpm: {
          patchedDependencies: {
            "@arms/rum-electron@0.0.3": "patches/arms.patch",
            "vitest@4.1.7": "patches/vitest.patch",
          },
        },
      }),
    );
    await mkdir(join(rootDir, "node_modules/@arms/rum-electron"), {
      recursive: true,
    });
    await mkdir(join(rootDir, "node_modules/vitest"), { recursive: true });
    await mkdir(join(rootDir, "node_modules/unrelated"), { recursive: true });

    const removed = await clearHoistedPatchedDependencyTargets({
      rootDir,
      packageJsonPath,
    });

    assert.deepEqual(removed.sort(), ["@arms/rum-electron", "vitest"]);
    await assert.rejects(access(join(rootDir, "node_modules/@arms/rum-electron")));
    await assert.rejects(access(join(rootDir, "node_modules/vitest")));
    await access(join(rootDir, "node_modules/unrelated"));
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
});
