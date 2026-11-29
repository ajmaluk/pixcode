import { LocalTtftRecorder } from "./contract.js";
import type { LocalTtftFacts } from "@pixcode/shared";

/** Checkpoint reuses existing protocol exports, and the actual first output is still confirmed by the content frame. */
export function createLocalRecorder(onCheckpoint: (facts: LocalTtftFacts) => void) {
  return new LocalTtftRecorder(undefined, undefined, onCheckpoint);
}
