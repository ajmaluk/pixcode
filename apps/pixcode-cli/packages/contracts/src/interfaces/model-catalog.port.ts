// ============================================================
// Model Catalog Port - A read-only snapshot boundary hosting a configured model
// ============================================================
// There is only one reason for existence:
// The tool layer needs to parse the model name ("GLM-5.3-Flash") mentioned by the user into a sub-agent selection for a workflow run, and the core
// The provider registry is not visible. The port passes in the host fact "what models are there", and the parsing itself remains in the core
// (Pure function, no I/O).
//
// Deliberate **synchronization, no I/O**: the call points are in the handlers of `resolveInput` and `ListModels`, and they should not be in either place
// In order to make a list and wait for the network; the host side just reads a registry view in memory.

/** A model entry in the directory (a provider × model combination). */
export interface ModelCatalogEntry {
  providerId: string;
  modelId: string;
  /** The human-readable name of the provider; it will be absent if not given by the registry (the read side returns `providerId`). */
  providerLabel?: string;
  /** The inference level supported by this model (the legal value of `$level`). A model without a gear is an empty array, not an absence. */
  reasoningLevels: string[];
  /** The default level of the registry; absent when `reasoningLevels` is empty. */
  defaultReasoningLevel?: string;
  contextWindow?: number;
  /** Whether this entry is the current selection of the session (provider + model are the same). At most one item in the entire table is true. */
  current: boolean;
  /** Reasons for not being available (no key configured, disabled by policy, etc.); available or absent. */
  disabledReason?: string;
}

export interface ModelCatalogPort {
  /**
   * List the models available at this moment.
   *
   * **Each call must read the live view of the registry** and never return a copy frozen during construction: the provider can be used in the session
   * It was added, deleted or modified in the middle (the lesson of the stale provider registry is that when the child agent holds the parent session constructor
   * Do not leave that copy of the adapter). An out-of-date catalog will cause parsing to pick up a model that no longer exists, and failure will have to go to the subagent.
   * It doesn't explode until the first time it's spoken - long before the user presses confirmation.
   */
  listModels(): ModelCatalogEntry[];
}
