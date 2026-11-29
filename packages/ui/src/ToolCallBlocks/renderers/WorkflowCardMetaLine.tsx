import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/**
 * A line of meta information at the top of the tool card body: light-colored label + equal-width value (source file name, run id...), with a light-colored note.
 * `marker` is completed `data-workflow-card-<marker>="true"`, tests and styles can be found according to it; `flag` is completed
 * `data-workflow-card-<marker>-<flag>="true"`, tells the fact that this line is additionally established.
 */
export function WorkflowCardMetaLine({
  marker,
  label,
  value,
  title,
  note,
  flag,
}: {
  marker: string;
  label: string;
  value: string;
  title?: string;
  note?: string;
  flag?: string;
}) {
  return (
    <p
      className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-ui-sm"
      {...{ [`data-workflow-card-${marker}`]: "true" }}
      {...(flag === undefined ? {} : { [`data-workflow-card-${marker}-${flag}`]: "true" })}
    >
      <span className="shrink-0 text-foreground-subtlest">{label}</span>
      <span className="min-w-0 truncate font-mono text-foreground-subtle" title={title ?? value}>
        {value}
      </span>
      {note === undefined ? null : (
        <span className="shrink-0 text-foreground-subtlest">· {note}</span>
      )}
    </p>
  );
}

/**
 * Revise the lineage in the line card body:
 * "Adjust run X" - which run this card needs to be changed to. `runId` is read from AmendWorkflow (`run_id`),
 * The same reading rule as the confirmation window; if the CreateWorkflow line does not have it, the card body will not have this line.
 *
 * `scriptInherited`: This revision omits the script and uses the predecessor's copy ("Keeping the predecessor's script"),
 * At the end of the line, say "the script remains unchanged" - there is no script on the card to collapse, and the lack of script is the purpose of this call.
 */
export function WorkflowAmendsLine({
  runId,
  scriptInherited = false,
}: {
  runId: string;
  scriptInherited?: boolean;
}) {
  const { intl } = usePixCodeIntl();
  return (
    <WorkflowCardMetaLine
      marker="amends"
      label={intl.formatMessage({ id: "chat.toolCall.workflow.amend.amends" })}
      value={runId}
      {...(scriptInherited
        ? {
            note: intl.formatMessage({ id: "chat.toolCall.workflow.amend.scriptUnchanged" }),
            flag: "script-inherited",
          }
        : {})}
    />
  );
}
