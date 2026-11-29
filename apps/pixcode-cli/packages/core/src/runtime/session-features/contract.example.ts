import { ModelRequestSessionFeature } from "@pixcode/contracts";
import type { AgentRuntimeInternal } from "../internal.js";
import { readSessionFeatures, recordSessionFeature } from "./contract.js";

/** After management, the snapshot read by the next model request issued by the same runtime will have this tag. */
export function exampleRecordThenRead(runtime: AgentRuntimeInternal): readonly string[] {
  recordSessionFeature.call(runtime, { feature: ModelRequestSessionFeature.WorkflowCmd });
  return readSessionFeatures(runtime);
}
