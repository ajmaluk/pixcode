import { expectTypeOf, it } from "vitest";
import type { ModelRequestSessionFeature } from "@pixcode/contracts";
import type { AgentRuntimeInternal } from "../../src/runtime/internal.js";
import {
  readSessionFeatures,
  recordSessionFeature,
  recordSessionFeatureFromToolSearchExposure,
  sessionFeatureFromToolSearchExposure,
  sessionFeaturesFromToolResult,
} from "../../src/runtime/session-features/contract.js";

// See session-features.test.ts for behavior and failure paths; this contract pins the management entry and read snapshot status.
it("The RBI entry is bound to runtime this, and reading returns a read-only tag array.", () => {
  expectTypeOf(recordSessionFeature).thisParameter.toEqualTypeOf<AgentRuntimeInternal>();
  expectTypeOf(recordSessionFeature).returns.toEqualTypeOf<boolean>();
  expectTypeOf(
    recordSessionFeatureFromToolSearchExposure,
  ).thisParameter.toEqualTypeOf<AgentRuntimeInternal>();
  expectTypeOf(readSessionFeatures).returns.toEqualTypeOf<readonly ModelRequestSessionFeature[]>();
  expectTypeOf(sessionFeaturesFromToolResult).returns.toEqualTypeOf<ModelRequestSessionFeature[]>();
  expectTypeOf(sessionFeatureFromToolSearchExposure).returns.toEqualTypeOf<
    ModelRequestSessionFeature | undefined
  >();
});
