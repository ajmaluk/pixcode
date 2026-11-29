import { describe, expect, it } from "vitest";

import { providerRegressionModule } from "#module";

// Manifest identity is verified here; calling behavior is covered by tests/regression.test.ts over the real Adapter chain.
describe("provider-regression contract", () => {
  it("declares its module manifest", () => {
    expect(providerRegressionModule.id).toBe("provider-regression");
  });
});
