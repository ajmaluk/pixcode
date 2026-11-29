/**
 * Supply gate for Resume callbacks in session context.
 *
 * Pressing Resume will actually start an engine, so there is no way to start the engine when Grayscale misses. Tool card footer
 * (create-workflow renderer) and the summary card (ConversationWorkflowDigests) both use "callback presence or not"
 * As the gate control of the button, as long as the supply point of the session context is disconnected, the two buttons will disappear together - there is no need to change the grayscale
 * Pass in the leaf components one by one. The run details panel uses its own sendCommand, and there is a synonymous door.
 *
 * Read-only sessions (shared read-only timelines) do not inherently provide Resume, this rule remains unchanged.
 *
 * Existing runs are rendered as usual: there are many cards, summaries, run panels and products, but they cannot be clicked.
 */
export function resolveWorkflowResumeHandler<THandler>(options: {
  readOnly: boolean | undefined;
  /** Pass false when the grayscale snapshot is not ready: it is not provided if it is unknown (fail-closed). */
  dynamicWorkflowEnabled: boolean;
  handler: THandler;
}): THandler | undefined {
  if (options.readOnly === true) return undefined;
  if (!options.dynamicWorkflowEnabled) return undefined;
  return options.handler;
}
