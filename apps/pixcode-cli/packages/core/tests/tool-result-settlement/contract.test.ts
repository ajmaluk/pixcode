import { expectTypeOf, it } from "vitest";
import { settleToolResults } from "../../src/runtime/methods/tool-result-settlement.js";
import type { ToolResultSettlement } from "../../src/runtime/tool-result-settlement/contract.js";

// Behavior and failure paths are covered by existing runtime settlement tests; this contract cannot narrow the input or lose the runtime's this.
it("Inherit the caller, parameters and asynchronous return contract of the original settlement method", () => {
  expectTypeOf(settleToolResults).toEqualTypeOf<ToolResultSettlement>();
  expectTypeOf<ReturnType<ToolResultSettlement>>().toEqualTypeOf<Promise<void>>();
});
