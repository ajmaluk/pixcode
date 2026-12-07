import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGeneratedFiles,
  checkGeneratedFiles,
  validateChangelog,
} from "../sync-release-notes.mjs";

const entry = (version, date, kind = "features", items = ["a change"]) => ({
  version,
  date,
  headline: "Headline",
  summary: "Summary",
  sections: [{ kind, items }],
});

test("checked-in changelog outputs match the canonical JSON", async () => {
  assert.deepEqual(await checkGeneratedFiles(), []);
});

test("the canonical changelog renders every generated surface", async () => {
  const files = await buildGeneratedFiles();
  assert.equal(files.length, 3);
  for (const file of files) {
    assert.ok(file.content.includes("1.0.2"), file.path);
    assert.ok(file.content.includes("1.0.1"), file.path);
    assert.ok(file.content.includes("1.0.0"), file.path);
  }
});

test("validation accepts newest-first data and normalizes section order", () => {
  const entries = validateChangelog({
    versions: [
      {
        ...entry("1.0.1", "2026-12-07"),
        sections: [
          { kind: "fixes", items: ["fixed"] },
          { kind: "features", items: ["added"] },
        ],
      },
      entry("1.0.0", "2026-12-02", "improvements"),
    ],
  });
  assert.deepEqual(
    entries[0].sections.map((section) => section.kind),
    ["features", "fixes"],
  );
});

test("validation rejects duplicates, wrong order, and empty content", () => {
  assert.throws(
    () =>
      validateChangelog({
        versions: [entry("1.0.1", "2026-12-07"), entry("1.0.1", "2026-12-02")],
      }),
    /duplicated/u,
  );
  assert.throws(
    () =>
      validateChangelog({
        versions: [entry("1.0.0", "2026-12-02"), entry("1.0.1", "2026-12-07")],
      }),
    /newest to oldest/u,
  );
  assert.throws(
    () => validateChangelog({ versions: [entry("1.0.1", "2026-12-07", "features", [])] }),
    /at least one item/u,
  );
  assert.throws(
    () => validateChangelog({ versions: [entry("1.0.1", "not-a-date")] }),
    /YYYY-MM-DD/u,
  );
  // Date.parse rolls 2026-02-31 over to March; the round-trip check must reject it.
  assert.throws(
    () => validateChangelog({ versions: [entry("1.0.1", "2026-02-31")] }),
    /YYYY-MM-DD/u,
  );
  assert.throws(
    () => validateChangelog({ versions: [entry("1.0.1", "2026-12-07", "unknown-kind")] }),
    /kind must be one of/u,
  );
});
