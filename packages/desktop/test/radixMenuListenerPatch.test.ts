import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ZCT-2114201711710621696 Return to guard: The keyboard detection once listening patch of @radix-ui/react-menu must exist.
//
// Chromium does not deduplicate duplicate registrations of once listeners (the same callback and capture still add new entries, which deviates from the DOM specification;
// Standard implementations such as jsdom will remove duplicates, so behavioral differences cannot be reproduced in jsdom single tests). handleKeyDown of radix menu
// Each time a key is pressed, a pair of pointerdown/pointermove once monitors are hung again. In Chromium/Electron, the number of key presses increases
// Linear accumulation and no stable cleanup path - keyboard-intensive sessions (terminals) can accumulate hundreds of thousands of listeners a day, overwhelming the renderer memory
// Trigger ANR. The patch changes to removing the old unconsumed listeners from the previous round before hanging a new pair, so that each menu instance has a constant maximum of one pair.
//
// This test asserts that patched products contain idempotent removal logic to prevent patches from being lost silently after dependency reinstallation or version floating.
// (If pnpm patchedDependencies does not match the version, an error will be reported, but this test is the last line of defense after reinstalling the same version).

const menuDist = join(process.cwd(), "node_modules", "@radix-ui", "react-menu", "dist");

function readDist(fileName: string): string {
  return readFileSync(join(menuDist, fileName), "utf8");
}

function assertIdempotentRebind(bundle: string, source: string): void {
  const down = source.indexOf('document.addEventListener("pointerdown", handlePointer');
  const move = source.indexOf('document.addEventListener("pointermove", handlePointer');
  expect(down, `${bundle}: pointerdown once listener registration must exist`).toBeGreaterThan(-1);
  expect(move, `${bundle}: pointermove once listener registration must exist`).toBeGreaterThan(-1);

  // Patch core: The same handler must be removed before each add to ensure that it does not accumulate with keystrokes under Chromium semantics.
  const removeDown = source.lastIndexOf(
    'document.removeEventListener("pointerdown", handlePointer',
    down,
  );
  const removeMove = source.lastIndexOf(
    'document.removeEventListener("pointermove", handlePointer',
    move,
  );
  expect(
    removeDown,
    `${bundle}: the previous round's unconsumed pointerdown listener must be removed before hanging a new once listener (ZCT-2114201711710621696)`,
  ).toBeGreaterThan(-1);
  expect(
    removeMove,
    `${bundle}: the previous round's unconsumed pointermove listener must be removed before hanging a new once listener (ZCT-2114201711710621696)`,
  ).toBeGreaterThan(-1);
  expect(
    removeDown,
    `${bundle}: pointerdown removal must be adjacent to its registration`,
  ).toBeGreaterThan(down - 400);
  expect(
    removeMove,
    `${bundle}: pointermove removal must be adjacent to its registration`,
  ).toBeGreaterThan(move - 400);
}

describe("radix react-menu listener patch", () => {
  it("index.mjs removes the old listener idempotently before hanging the once listener", () => {
    assertIdempotentRebind("index.mjs", readDist("index.mjs"));
  });

  it("index.js (CJS) removes the old listener idempotently before hanging the once listener", () => {
    assertIdempotentRebind("index.js", readDist("index.js"));
  });
});
