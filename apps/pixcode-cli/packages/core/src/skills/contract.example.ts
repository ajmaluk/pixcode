/**
 * skill-live-catalog Standard call example: When preparing for normal input, collect an increment based on the current snapshot and valid history.
 */
import type { SkillLoadOutcome } from "@pixcode/contracts";
import type { RuntimeMessageEntry } from "../agent/message-history.js";
import { collectSkillsListingAttachment } from "./listing.js";

export function exampleSkillLiveCatalog(
  catalog: SkillLoadOutcome,
  history: readonly RuntimeMessageEntry[],
  tools: readonly { name: string }[],
) {
  // When there is no new row, undefined is returned; when there is a new row, the caller persists it first and then submits it to the history.
  return collectSkillsListingAttachment({ outcome: catalog, entries: history, tools });
}
