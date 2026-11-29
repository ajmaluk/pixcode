/**
 * Public entrance to the session capabilities tag (docs/design/v2/model/session-features-header.md).
 * RBI only adjusts recordSessionFeature/recordSessionFeaturesFromToolResults/
 * recordSessionFeatureFromToolSearchExposure;Outbound request read-only readSessionFeatures.
 */
export {
  buildSessionFeaturesEntry,
  parseSessionFeaturesEntryData,
  readSessionFeatures,
  recordSessionFeature,
  recordSessionFeatureFromToolSearchExposure,
  recordSessionFeaturesFromToolResults,
  restoreSessionFeaturesOnResume,
  sessionFeatureFromToolSearchExposure,
  sessionFeaturesFromPersistedMessages,
  sessionFeaturesFromToolResult,
  writeSessionFeaturesEntryAfterFirstPersist,
} from "./session-features.js";
export type { SessionFeaturesEntryData } from "./session-features.js";
