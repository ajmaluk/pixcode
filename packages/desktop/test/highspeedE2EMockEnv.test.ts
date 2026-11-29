import { describe, expect, it } from "vitest";

import { resolveHighspeedE2EMockScenario } from "./e2e/helpers/highspeed-mock-env.js";

describe("Highspeed E2E mock env", () => {
  it.each([
    ["conversation-session-highspeed-card.test.ts", "hit-fast"],
    ["conversation-session-highspeed-card-draw-timeout.test.ts", "hit-after-timeout"],
    ["conversation-session-highspeed-card-draw-miss.test.ts", "miss"],
    ["conversation-session-highspeed-card-fallback-unlocks-model.test.ts", "hit-invalid-model"],
    ["conversation-session-highspeed-card-admission-retains-draft.test.ts", "hit-invalid-model"],
  ] as const)("For spec file %s, injects the %s scenario", (spec, scenario) => {
    expect(resolveHighspeedE2EMockScenario([`./test/e2e/conversation-session/${spec}`])).toBe(
      scenario,
    );
  });

  it("Compatible with Windows path separators", () => {
    expect(
      resolveHighspeedE2EMockScenario([
        ".\\test\\e2e\\conversation-session\\conversation-session-highspeed-card-draw-miss.test.ts",
      ]),
    ).toBe("miss");
  });

  it("Unregistered specs are not equipped with Mocks to avoid accidental drawing of cards in ordinary sessions.", () => {
    expect(
      resolveHighspeedE2EMockScenario([
        "./test/e2e/conversation-session/presentation/conversation-session-v4-scroll.test.ts",
      ]),
    ).toBeNull();
    expect(resolveHighspeedE2EMockScenario([])).toBeNull();
  });
});
