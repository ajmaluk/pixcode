import { ToolSearchAnnouncementSchema, projectToolReferences } from "./contract.js";

/** The same original history can generate two requests respectively, and the caller does not save the projection result as a new history. */
export function exampleToolSearchModeSwitch(
  entries: Parameters<typeof projectToolReferences>[0],
  tools: Parameters<typeof projectToolReferences>[2],
) {
  return {
    local: projectToolReferences(entries, "local", tools),
    native: projectToolReferences(entries, "native", tools),
  };
}

/** Name increments do not include connection status and are still recognized by old strict readers. */
export const namesDeltaExample = ToolSearchAnnouncementSchema.parse({
  addedNames: ["Example"],
  removedNames: [],
  readdedNames: [],
});
