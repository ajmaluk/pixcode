import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { auditTelemetryFields } from "./lib/telemetry-field-contract.mjs";

const { values } = parseArgs({
  options: {
    capture: { type: "string" },
    "artifact-dir": { type: "string" },
    "no-sync": { type: "boolean", default: false },
  },
});
if (!values.capture) throw new Error("Requires --capture <this round telemetry parity JSON>");
const capture = JSON.parse(await readFile(values.capture, "utf8"));
if (!Array.isArray(capture.eventReport)) throw new Error("capture.eventReport must be an array");
const result = await auditTelemetryFields({
  records: capture.eventReport,
  artifactDir: values["artifact-dir"],
  sync: values["no-sync"] ? false : undefined,
});
console.log(JSON.stringify(result, null, 2));
if (result.errors.length) process.exitCode = 1;
