import type { RegressionReport } from "#contract";

export function redact(text: string, secrets: readonly string[]): string {
  let result = text;
  for (const secret of [...secrets].sort((a, b) => b.length - a.length))
    if (secret) result = result.split(secret).join("[REDACTED]");
  // The general Key prefix is ​​only matched at word boundaries to avoid accidentally deleting sk- in common identifiers such as task-platform.
  return result
    .replace(/\bsk-[\w-]+/g, "[REDACTED]")
    .replace(/(Bearer\s+)[^\s"\\]+/gi, "$1[REDACTED]");
}
export function median(values: (number | null)[]): number | null {
  const sorted = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
const cell = (value: unknown) =>
  String(value ?? "Not provided")
    .replaceAll("|", "\\|")
    .replace(/[\r\n]+/g, " ")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
export function renderReport(report: RegressionReport): string {
  const counts = [
    "passed",
    "review",
    "failed",
    "skipped",
    "untested",
    "cancelled",
    "pending",
    "running",
  ]
    .map((s) => `${s}: ${report.rows.filter((r) => r.status === s).length}`)
    .join(" · ");
  const lines = [
    "# Provider regression report",
    "",
    `time:${report.startedAt} · revision ${report.revision} · ${report.dryRun ? "Preview only" : "actual execution"}`,
    `Configuration fingerprint: ${report.configHash}`,
    `List fingerprint: ${report.listHash}`,
    "",
    counts,
    "Execution path: session = PixCode session; websearch-handler = product search; adapter-probe = underlying special project. review = To be reviewed; failure of a special project does not directly represent an App failure.",
    "",
    `Reasoning task: ${report.reasoningTask.id} · Output budget: ${report.reasoningTask.maxOutputTokens ?? "model limit"} tokens (bounded by model limit) · Timeout: ${report.reasoningTask.timeoutMs} ms`,
    "",
    report.reasoningTask.prompt
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n"),
    "",
    "Passing the architecture question only means passing the call, parameters and non-null answers, and the design quality is subject to manual review.",
    "",
    "| Provider | Model | Use case | Gear | Times | Result | Execution path | Number of requests | Thinking token | Visible thinking characters | First text ms | Total ms | Parameter verification | Description |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const r of report.rows)
    lines.push(
      `| ${[r.providerId, r.modelId, r.caseId, r.reasoningLevel, r.repetition, r.status, r.executionPath, r.requestCount, r.reasoningTokens, r.reasoningCharacters, r.firstTextMs, r.durationMs, r.parameterCheck, r.detail].map(cell).join(" | ")} |`,
    );
  lines.push(
    "",
    "## Compare the same question step by step (median)",
    "",
    "Only samples that pass and have this indicator are used; no zero padding is not provided. The visible text may be a summary, and the length difference is not the only criterion for the gear to take effect.",
    "",
    "| Provider | Model | Gear | Pass/Total | Thought token (number of samples) | Characters (number of samples) | First text ms | Total ms |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  );
  const groups = new Map<string, typeof report.rows>();
  for (const r of report.rows.filter((r) => r.caseId === "REASON-001")) {
    const key = JSON.stringify([r.providerId, r.modelId, r.reasoningLevel]);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  for (const rows of groups.values()) {
    const passed = rows.filter((r) => r.status === "passed");
    const first = rows[0];
    const stat = (key: "reasoningTokens" | "reasoningCharacters") =>
      `${cell(median(passed.map((r) => r[key])))} (${passed.filter((r) => r[key] !== null).length})`;
    lines.push(
      `| ${[first.providerId, first.modelId, first.reasoningLevel, `${passed.length}/${rows.length}`, stat("reasoningTokens"), stat("reasoningCharacters"), median(passed.map((r) => r.firstTextMs)), median(passed.map((r) => r.durationMs))].map(cell).join(" | ")} |`,
    );
  }
  lines.push("", "## Final answer to the architecture question (for human review)", "");
  for (const r of report.rows.filter((r) => r.caseId === "REASON-001" && r.answer)) {
    lines.push(
      `### ${cell(r.providerId)} / ${cell(r.modelId)} / ${cell(r.reasoningLevel)} / ${r.repetition} times`,
      "",
      r.answer
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n"),
      "",
    );
  }
  lines.push("", "Do not save the thought text. This result only covers the listed models and use cases, and does not verify the context and output capacity upper bounds.", "");
  return lines.join("\n");
}
