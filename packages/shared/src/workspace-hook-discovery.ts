// The discovery barrel previously exposed monotonicity and mutation APIs together,
// creating a second exposure path: consumers could bypass independent subpaths, and Desktop builds
// once failed to start due to bad re-exports. Single-source requires "one API, one exposure path":
// this file only exports config/digest needed for discovery; mutation and monotonicity must be consumed directly from their own package subpaths.
export * from "./workspace-hook-config.js";
export * from "./workspace-hook-digest.js";
