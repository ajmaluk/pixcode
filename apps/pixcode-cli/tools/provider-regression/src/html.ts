import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import type { RegressionReport, RegressionRow } from "#contract";
import { atomicWrite } from "#regression/persistence";
import { median } from "#regression/report";

const count = z.number().int().nonnegative();
const metric = z.number().nonnegative().nullable();
const parallel = z.object({ models: count.positive(), cases: count.positive() });
const reportSchema = z.object({
  schemaVersion: z.literal(1).optional(),
  runId: z.string().optional(),
  status: z.enum(["running", "completed", "cancelled", "error"]).optional(),
  startedAt: z.string(),
  updatedAt: z.string().optional(),
  endedAt: z.string().nullable().optional(),
  configHash: z.string(),
  listHash: z.string(),
  revision: count,
  dryRun: z.boolean(),
  execution: z
    .object({
      concurrency: parallel.extend({ providers: count.positive() }),
      targets: z.array(
        z.object({ providerId: z.string(), modelIds: z.array(z.string()), concurrency: parallel }),
      ),
    })
    .optional(),
  reasoningTask: z.object({
    id: z.string(),
    prompt: z.string(),
    maxOutputTokens: count.positive().nullable(),
    timeoutMs: count.positive(),
  }),
  rows: z.array(
    z.object({
      providerId: z.string(),
      modelId: z.string(),
      caseId: z.string(),
      reasoningLevel: z.string(),
      repetition: count.positive(),
      status: z.enum([
        "pending",
        "running",
        "passed",
        "failed",
        "skipped",
        "untested",
        "cancelled",
        "review",
      ]),
      startedAt: z.string().nullable().optional(),
      endedAt: z.string().nullable().optional(),
      maxOutputTokens: count.positive().optional(),
      executionPath: z.enum(["session", "websearch-handler", "adapter-probe"]).optional(),
      requestCount: count.optional(),
      detail: z.string(),
      reasoningTokens: metric,
      reasoningCharacters: metric,
      firstTextMs: metric,
      durationMs: metric,
      finishReason: z.string().nullable(),
      answer: z.string(),
      requestParameters: z.array(z.record(z.string(), z.unknown())),
      parameterCheck: z.enum(["matched", "mismatch", "unobserved"]),
    }),
  ),
});

export function parseReport(value: unknown): RegressionReport {
  return reportSchema.parse(value);
}
const escape = (value: unknown) =>
  String(value ?? "Not provided")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const labels: Record<RegressionRow["status"], string> = {
  pending: "Not completed (queued)",
  running: "Not completed (in progress)",
  passed: "pass",
  failed: "fail",
  skipped: "jump over",
  untested: "Not executed",
  cancelled: "Canceled",
  review: "To be reviewed",
};
function summary(rows: RegressionRow[]) {
  return Object.entries(labels)
    .map(([status, label]) => `${label} ${rows.filter((r) => r.status === status).length}`)
    .join(" · ");
}
function table(headers: string[], rows: unknown[][]) {
  return `<div class="scroll"><table><thead><tr>${headers.map((h) => `<th>${escape(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((v) => `<td>${escape(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

export function renderHtmlReport(report: RegressionReport): string {
  const groups = new Map<string, Map<string, RegressionRow[]>>();
  for (const row of report.rows) {
    let models = groups.get(row.providerId);
    if (!models) {
      models = new Map();
      groups.set(row.providerId, models);
    }
    const rows = models.get(row.modelId) ?? [];
    rows.push(row);
    models.set(row.modelId, rows);
  }
  const terminal = report.rows.filter(
    (r) => r.status !== "pending" && r.status !== "running",
  ).length;
  const runStatus =
    report.status === "running"
      ? "Unfinished (may still be running or may have been interrupted)"
      : report.status === "completed"
        ? "This round has ended (see the use case results for passing conditions)"
        : report.status === "cancelled"
          ? "This round has been canceled"
          : report.status === "error"
            ? "Run error"
            : "Not documented (legacy results)";
  const content = [...groups]
    .map(([provider, models]) => {
      const target = report.execution?.targets.find((t) => t.providerId === provider);
      return `<section><h2>${escape(provider)}</h2><p>Model parallelism:${escape(target?.concurrency.models ?? "Not recorded")} · Per-model use case parallelization:${escape(target?.concurrency.cases ?? "Not recorded")}</p>${[
        ...models,
      ]
        .map(([model, rows]) => {
          const reasoning = rows.filter((r) => r.caseId === "REASON-001");
          const levels = [...new Set(reasoning.map((r) => r.reasoningLevel))];
          return `<article><h3>${escape(model)}</h3><p>${escape(summary(rows))}</p>
        ${table(
          [
            "use case",
            "gear",
            "order",
            "result",
            "Execution path",
            "Number of requests",
            "Output budget",
            "thinking token",
            "Thinking characters",
            "First text ms",
            "Total ms",
            "end reason",
            "Parameter verification",
          ],
          rows.map((r) => [
            r.caseId,
            r.reasoningLevel,
            r.repetition,
            labels[r.status],
            r.executionPath ?? "Not recorded",
            r.requestCount ?? "Not recorded",
            r.executionPath === "session"
              ? "Product dynamic budget (see request parameters)"
              : (r.maxOutputTokens ?? "Not recorded"),
            r.reasoningTokens,
            r.reasoningCharacters,
            r.firstTextMs,
            r.durationMs,
            r.finishReason,
            r.parameterCheck,
          ]),
        )}
        ${
          reasoning.length
            ? `<h4>Comparison of thinking gears for the same question</h4><p>The single results are shown in the table above; the table below only summarizes the median of the passing samples. When the number of samples is 1, it is the observation. Truncated, failed or incomplete items will not be included in the summary; unknown indicators will not be filled with zeros. </p>${table(
                [
                  "gear",
                  "passed/total",
                  "Think token (number of samples)",
                  "ThinkCharacter(number of samples)",
                  "First text ms",
                  "Total ms",
                ],
                levels.map((level) => {
                  const all = reasoning.filter((r) => r.reasoningLevel === level);
                  const passed = all.filter((r) => r.status === "passed");
                  const stat = (key: "reasoningTokens" | "reasoningCharacters") =>
                    `${median(passed.map((r) => r[key])) ?? "Not provided"} (${passed.filter((r) => r[key] !== null).length})`;
                  return [
                    level,
                    `${passed.length} / ${all.length}`,
                    stat("reasoningTokens"),
                    stat("reasoningCharacters"),
                    median(passed.map((r) => r.firstTextMs)),
                    median(passed.map((r) => r.durationMs)),
                  ];
                }),
              )}`
            : ""
        }
        ${rows.map((r) => `<details><summary>${escape(`${r.caseId} / ${r.reasoningLevel} / ${r.repetition} · ${labels[r.status]}`)}</summary><p>${escape(r.detail)}</p><p>Started: ${escape(r.startedAt ?? "Not recorded")} · Ended: ${escape(r.endedAt ?? "Not recorded")}</p><h4>Request Parameters</h4><pre>${escape(JSON.stringify(r.requestParameters, null, 2))}</pre><h4>Final Answer</h4><pre>${escape(r.answer || "No final answer yet")}</pre></details>`).join("")}
      </article>`;
        })
        .join("")}</section>`;
    })
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>Provider Model Regression Report</title><style>
    :root{color-scheme:light dark;font-family:system-ui,sans-serif;line-height:1.6;background:light-dark(#f6f7f9,#151719);color:light-dark(#19212c,#e6e9ee)}
    body{max-width:1400px;margin:auto;padding:24px}h1,h2,h3{line-height:1.3}section,header{background:light-dark(#fff,#21252a);border:1px solid light-dark(#d8dee6,#414953);border-radius:12px;padding:24px;margin-bottom:24px}article{border-top:1px solid light-dark(#d8dee6,#414953);padding:16px 0}p,summary,pre{overflow-wrap:anywhere}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:10px;text-align:left;border-bottom:1px solid light-dark(#d8dee6,#414953);white-space:nowrap}th{background:light-dark(#eef1f5,#30363d)}details{border:1px solid light-dark(#d8dee6,#414953);border-radius:6px;padding:12px;margin:12px 0}summary{cursor:pointer;font-weight:600}pre{white-space:pre-wrap;font-family:ui-monospace,monospace}progress{width:100%;accent-color:#5389e8}@media(max-width:600px){body{padding:10px}section,header{padding:14px}}@media print{body{max-width:none}.scroll{overflow:visible}th,td{white-space:normal}}
    </style></head><body><header><h1>Provider model regression report</h1><p>session: PixCode session; websearch-handler: product search; adapter-probe: bottom-level special project. Pending review does not mean adaptation failure; failure of a special project does not directly represent an App failure.</p><p>${escape(runStatus)} · ${report.dryRun ? "Preview only, model not called" : "actual execution"}</p><p>Already have results ${terminal} / ${report.rows.length}</p><progress aria-label="Result progress recorded" max="${Math.max(1, report.rows.length)}" value="${terminal}"></progress><p>${escape(summary(report.rows))}</p><p>run:${escape(report.runId ?? "Not recorded")}<br>start:${escape(report.startedAt)}<br>Snapshot:${escape(report.updatedAt ?? "Not recorded")}<br>Finish:${escape(report.endedAt ?? "Not recorded")}<br>revision:${report.revision}<br>Configure fingerprint:${escape(report.configHash)}<br>Manifest fingerprint:${escape(report.listHash)}</p><p>Global parallel configuration:${escape(report.execution ? JSON.stringify(report.execution.concurrency) : "Not recorded")}</p><p>Test output budget:${escape(report.reasoningTask.maxOutputTokens ?? "Use per-model configuration caps")} · Single item timeout:${report.reasoningTask.timeoutMs} ms</p><details><summary>Thought questions:${escape(report.reasoningTask.id)}</summary><pre>${escape(report.reasoningTask.prompt)}</pre></details><p>Passing the architecture question only means that the request, parameters and non-empty answers are passed; the design quality is subject to manual review. The length does not need to grow monotonically, and the parallel time consumption is only observed in this round and is not used as a strict performance benchmark. The incomplete status cannot be used to determine whether the process is still running. Do not save the thought text.</p></header>${content}</body></html>`;
}

export async function generateHtmlReport(input: string, output?: string): Promise<string> {
  const destination = resolve(output ?? join(dirname(resolve(input)), "report.html"));
  if (destination === resolve(input)) throw new Error("HTML output cannot overwrite JSON input");
  const report = parseReport(JSON.parse(await readFile(input, "utf8")));
  await atomicWrite(destination, renderHtmlReport(report));
  return destination;
}
