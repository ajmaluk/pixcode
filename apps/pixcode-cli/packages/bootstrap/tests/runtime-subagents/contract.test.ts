import { expect, it } from "vitest";
import {
  parseRuntimeSubagentConfig,
  subagentProfilesFromSnapshot,
} from "../../src/runtime-subagents/index.js";
import { exampleSubagentConfiguration } from "../../src/runtime-subagents/contract.example.js";
it("Preserve injection namespace, Host fallback does not mix into disk configuration", () => {
  expect(parseRuntimeSubagentConfig(exampleSubagentConfiguration).profiles[0]?.name).toBe(
    "tools/review",
  );
  expect(subagentProfilesFromSnapshot({ kind: "built-in-fallback" })).toEqual({
    profiles: [],
    builtInModelSelectionOverrides: {},
    pluginAgentModelSelectionOverrides: {},
  });
});
