// ============================================================
// The line in the transposition where the revision takes effect in place (docs/dynamic-workflow/concurrency.md)
// ============================================================
// Only the upper limit of concurrency is changed, and when the run is in flight, `AmendWorkflow` does not compile or create a new run, but only changes the upper limit of that run. then
// There is no card to draw in this row: the run card is in the round in which it is started, and drawing another card will read it as a second run; while the original static card
// It will display "verification passed·run X adjusted·script unchanged", but none of the three things happened.
//
// What is drawn is the setting line (`WorkflowSettingsChangeRow`) left by the GUI "Configuration", which is word for word - who does the same thing?
// Initiation should not be read in two ways. The only difference is that it is clickable: the tool line is the landing point of this step of the model, and the user returns to that run from here.

import type { WorkflowSettingsAmendMeta } from "@pixcode/shared/pixcode-protocol-v4";
import { WorkflowSettingsChangeRow } from "@/components/workflow-timeline/WorkflowSettingsChangeRow.js";

/**
 * Enter the number in the parameter → set the metadata of the wheel. The two are originally two notations for the same thing (GUI wheel metadata, tool wheel metadata
 * Input parameters), after mapping to the same shape, there is only one implementation left.
 *
 * `requested` is the number issued by the model (readWorkflowRetuneCall). It has no upper limit - the default concurrency D is the starting point is not
 * Ceiling, the number higher than D is the effective number. So here D (the `ceiling` key of the metadata, whose name is earlier than "default concurrency")
 * Hand over to the wording rules together: `workflowSettingsChangeSegments` treat `to === D` and `to` equally and read both
 * "The upper limit is restored to default" (equal to default = this run does not have its own bounds), and the rest of the numbers remain the same. D Unknown (that run has been
 * When the projection is eliminated, or the old CLI does not send it), the request value can only be read.
 *
 * `from` is not filled in: I don’t know what the value of the input parameter was before it was changed, and the wording of this line only reads `to`. `predecessorRunId` is also left blank——
 * There is no predecessor (workflow-row-meta.ts) for in-place effect.
 */
function retuneAsAmendMeta(
  requested: number | null,
  defaultConcurrency: number | undefined,
): WorkflowSettingsAmendMeta {
  return {
    maxConcurrency: requested === null ? {} : { to: requested },
    ...(defaultConcurrency === undefined ? {} : { ceiling: defaultConcurrency }),
  };
}

export function WorkflowRetuneRow({
  defaultConcurrency,
  onOpen,
  requested,
  runId,
}: {
  /** Default concurrency D (that run's projected reading `run.concurrencyCeiling`); absent if unknown. */
  defaultConcurrency?: number;
  /** Open the details page of this run; when the host does not provide (read-only, grayscale off), this line is just a record. */
  onOpen?: () => void;
  requested: number | null;
  runId: string;
}) {
  const row = (
    <WorkflowSettingsChangeRow amend={retuneAsAmendMeta(requested, defaultConcurrency)} />
  );
  if (onOpen === undefined) {
    return (
      <div data-testid="workflow-retune-row" data-workflow-retune-run-id={runId}>
        {row}
      </div>
    );
  }
  return (
    <button
      className="flex w-full min-w-0 cursor-pointer rounded-md px-1 text-left transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring/40"
      data-testid="workflow-retune-row"
      data-workflow-retune-run-id={runId}
      onClick={onOpen}
      type="button"
    >
      {row}
    </button>
  );
}
