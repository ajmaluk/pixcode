import type { HighspeedMockScenario } from "@pixcode/shared";

export const HIGHSPEED_MOCK_SCENARIO_ENV = "PIXCODE_HIGHSPEED_MOCK_SCENARIO";

// The Mock scene is fixed in the Host process and cools down for 2 minutes after drawing. A spec file can only complete the draw once.
// So each scene corresponds to a spec file (docs/highspeed/highspeed-card-spec.md §7).
// File names are not substrings of each other, and matching by includes will not string the scene.
const HIGHSPEED_E2E_SPEC_SCENARIOS: ReadonlyArray<readonly [string, HighspeedMockScenario]> = [
  ["conversation-session-highspeed-card.test.ts", "hit-fast"],
  ["conversation-session-highspeed-card-draw-timeout.test.ts", "hit-after-timeout"],
  ["conversation-session-highspeed-card-draw-miss.test.ts", "miss"],
  ["conversation-session-highspeed-card-fallback-unlocks-model.test.ts", "hit-invalid-model"],
  ["conversation-session-highspeed-card-admission-retains-draft.test.ts", "hit-invalid-model"],
  ["conversation-session-highspeed-queue-edit.test.ts", "hit-queue-edit"],
];

/** Unregistered spec returns null: Host is not equipped with Mock to avoid accidental drawing of cards in the default suite by ordinary sessions. */
export function resolveHighspeedE2EMockScenario(
  specs: readonly string[],
): HighspeedMockScenario | null {
  for (const spec of specs) {
    const normalized = spec.replaceAll("\\", "/");
    const matched = HIGHSPEED_E2E_SPEC_SCENARIOS.find(([marker]) => normalized.includes(marker));
    if (matched) return matched[1];
  }
  return null;
}
