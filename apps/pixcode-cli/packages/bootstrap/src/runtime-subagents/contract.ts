import type { SubagentRuntimeState } from "@pixcode/shared";
/** File IO is completed by the loader; this module only parses the injected text and does not read the disk or supplement the Host snapshot. */
export interface RuntimeSubagentConfiguration {
  documents: { content: string; path: string; namespace?: string; source: "user" | "project" }[];
  state: SubagentRuntimeState;
}
