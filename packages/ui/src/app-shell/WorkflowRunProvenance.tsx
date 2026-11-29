// ============================================================
// The ins and outs of the details page
// ============================================================
// Detach (max-lines gate) from WorkflowRunSidePaneSections.tsx. Two kinds of runs have this part: the one started directly by the center
// Revised with "Configuration".
// There is no run initiated by the tool path - its origin is the CreateWorkflow line in the transcription. Read only, no action.

import { Fragment, memo } from "react";
import type { WorkflowLaunchMeta } from "@pixcode/shared/pixcode-protocol-v4";
import { workflowSettingsProvenanceRows } from "@/components/workflow-timeline/workflowSettingsChange.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/** Actual parameter value: The string is as is, and the rest is `JSON.stringify` (same normalization as the actual parameter window/notification). */
function formatArgValue(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * Hub launch: "Launched by you from the workflow hub · time" and the scope logo, below which is the description and argument key value table.
 * "Configuration" revision: "You adjust settings·time", no scope logo, one line for each change "{from} → {to}".
 */
export const WorkflowRunProvenance = memo(function WorkflowRunProvenance({
  meta,
  providerName,
  startedAt,
}: {
  meta: WorkflowLaunchMeta;
  /** providerId → providername (same lookup as the model segment of the summary row); absent returns bare modelId. */
  providerName?: (providerId: string) => string | undefined;
  /** StartAt of the start wheel/setting wheel; if absent, the time will not be written. */
  startedAt?: number;
}) {
  const { intl, locale } = usePixCodeIntl();
  const amend = meta.amend;
  const caption = intl.formatMessage({
    id:
      amend === undefined
        ? "chat.workflowLaunch.startedByYou"
        : "chat.workflowLaunch.settingsChangedByYou",
  });
  const time =
    startedAt === undefined
      ? undefined
      : // The time is formatted according to the interface language, not the system language
        new Intl.DateTimeFormat(locale, {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(startedAt);
  const rows =
    amend === undefined
      ? Object.entries(meta.args ?? {}).map(([key, value]) => ({
          key,
          label: key,
          value: formatArgValue(value),
        }))
      : workflowSettingsProvenanceRows(amend, {
          formatMessage: intl.formatMessage.bind(intl),
          ...(providerName === undefined ? {} : { providerName }),
        });

  return (
    <div
      className="shrink-0 border-b border-border px-4 py-3"
      data-testid="workflow-run-provenance"
      data-workflow-launch-kind={amend === undefined ? "launch" : "settings"}
      {...(meta.scope === undefined ? {} : { "data-workflow-launch-scope": meta.scope })}
    >
      <div className="flex min-w-0 items-center gap-2 text-ui-xs text-foreground-subtle">
        <span className="min-w-0 truncate">
          {time === undefined ? caption : `${caption} · ${time}`}
        </span>
        {/* Scope logo: A small logo class for reuse hubs (rounded-sm border small characters). The settings wheel has no saved files, so it has no scope. */}
        {amend !== undefined || meta.scope === undefined ? null : (
          <span
            className="shrink-0 rounded-sm border border-border px-1.5 py-0.5 leading-none text-foreground-subtlest"
            data-testid="workflow-run-provenance-scope"
          >
            {intl.formatMessage({ id: `chat.workflowLaunch.scope.${meta.scope}` })}
          </span>
        )}
      </div>
      {amend === undefined && meta.description ? (
        <p className="mt-1 min-w-0 text-ui-sm leading-5 text-foreground-subtle">
          {meta.description}
        </p>
      ) : null}
      {/* Key-value table: The actual parameters are the key mono and the value mono, single-line truncation (title full text); the setting change is the human label, and the value is still a single line.
          The side panels have plenty of vertical space and do not fold. */}
      {rows.length > 0 ? (
        <dl
          className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1"
          data-testid={
            amend === undefined
              ? "workflow-run-provenance-args"
              : "workflow-run-provenance-settings"
          }
        >
          {rows.map((row) => (
            <Fragment key={row.key}>
              <dt
                className={
                  amend === undefined
                    ? "truncate font-mono text-ui-xs text-foreground-subtle"
                    : "truncate text-ui-xs text-foreground-subtle"
                }
              >
                {row.label}
              </dt>
              <dd
                className={
                  amend === undefined
                    ? "truncate font-mono text-ui-xs text-foreground"
                    : "truncate text-ui-xs text-foreground tabular-nums"
                }
                title={row.value}
              >
                {row.value}
              </dd>
            </Fragment>
          ))}
        </dl>
      ) : null}
    </div>
  );
});
