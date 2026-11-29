import { constants, createWriteStream } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readdir, realpath, rm, stat } from "node:fs/promises";
import { arch, platform, release } from "node:os";
import { join, posix } from "node:path";
import { pipeline } from "node:stream/promises";
import { ZipFile } from "yazl";
import { parseAgentProcessExitDiagnostic } from "@pixcode/shared/agent-crash-diagnostic";
import {
  redactFeedbackText,
  PIXCODE_VERSION,
  PIXCODE_COMMIT,
  CLI_MEMORY_FILE_PATTERN,
  CLI_MEMORY_MAX_FILE_BYTES,
  CLI_MEMORY_MAX_FILES,
  sanitizeCliMemoryDiagnostic,
} from "@pixcode/shared";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_BYTES = 32 * 1024 * 1024;

export interface FeedbackLogSource {
  directory: string;
  archivePrefix: string;
  exitLogsOnly?: boolean;
  /** Only collect file names listed in the root directory; used to allow single files to enter the configuration entry of the archive. */
  includeFileNames?: readonly string[];
  /** By default, only locally modified files of the day are collected; the configuration file can turn off this restriction. */
  onlyCurrentDay?: boolean;
  /** The configuration file uses structured security projection to avoid uploading plug-in custom sensitive items. */
  contentPolicy?: "diagnostic" | "cli-config" | "cli-memory";
}

function diagnosticEncoding(buffer: Buffer): "utf-8" | "utf-16le" | "utf-16be" {
  return buffer[0] === 0xff && buffer[1] === 0xfe
    ? "utf-16le"
    : buffer[0] === 0xfe && buffer[1] === 0xff
      ? "utf-16be"
      : "utf-8";
}

function decodeDiagnosticLog(buffer: Buffer, encoding = diagnosticEncoding(buffer)): string | null {
  try {
    const text = new TextDecoder(encoding, { fatal: true }).decode(buffer);
    for (const character of text) {
      const code = character.charCodeAt(0);
      if (code < 32 && code !== 9 && code !== 10 && code !== 13) return null;
    }
    return text;
  } catch {
    return null;
  }
}

function decodeDiagnosticTail(
  buffer: Buffer,
  encoding: ReturnType<typeof diagnosticEncoding>,
  jsonLines: boolean,
): string | null {
  const newline =
    encoding === "utf-8"
      ? Buffer.from([10])
      : Buffer.from(encoding === "utf-16le" ? [10, 0] : [0, 10]);
  const width = newline.length;
  let first = -1;
  let last = -1;
  for (
    let index = buffer.indexOf(newline);
    index >= 0;
    index = buffer.indexOf(newline, index + width)
  ) {
    if (index % width === 0) {
      if (first < 0) first = index;
      last = index;
    }
  }
  if (first < 0 || last <= first) return "";
  const text = decodeDiagnosticLog(buffer.subarray(first + width, last + width), encoding);
  if (text === null) return null;
  // The cutoff point may fall within multiple lines of text or within the private key. Only independent log records are kept, and continuation lines without field names cannot be treated as safe text.
  return text
    .split(/\r?\n/)
    .filter((line) => {
      if (/^\[\d{4}-\d{2}-\d{2}[ T][^\]]+\] \[(?:debug|info|warn|error)\]/i.test(line)) return true;
      if (!jsonLines || !line.startsWith("{")) return false;
      try {
        return typeof JSON.parse(line) === "object";
      } catch {
        return false;
      }
    })
    .map((line) => `${line}\n`)
    .join("");
}

type SafeScalarType = "boolean" | "number" | "string";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function pickSafeSection(
  value: unknown,
  scalarFields: Readonly<Record<string, SafeScalarType>> = {},
  stringArrayFields: readonly string[] = [],
  booleanMapFields: readonly string[] = [],
): Record<string, unknown> | undefined {
  if (!isRecord(value)) return undefined;
  const result: Record<string, unknown> = {};
  for (const [key, type] of Object.entries(scalarFields)) {
    if (typeof value[key] === type) result[key] = value[key];
  }
  for (const key of stringArrayFields) {
    const candidate = value[key];
    if (Array.isArray(candidate) && candidate.every((item) => typeof item === "string")) {
      result[key] = candidate;
    }
  }
  for (const key of booleanMapFields) {
    const candidate = value[key];
    if (
      isRecord(candidate) &&
      Object.values(candidate).every((item) => typeof item === "boolean")
    ) {
      result[key] = candidate;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** Only the non-sensitive configuration of CLI is projected; unknown fields such as plug-in options, MCP, network and hooks are all discarded. */
function sanitizeCliConfig(text: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;

  const projection: Record<string, unknown> = {};
  const root = pickSafeSection(parsed, { model: "string" });
  if (root) Object.assign(projection, root);
  const sections: ReadonlyArray<{
    key: string;
    scalarFields: Readonly<Record<string, SafeScalarType>>;
    stringArrayFields?: readonly string[];
    booleanMapFields?: readonly string[];
  }> = [
    { key: "modelStream", scalarFields: { idleTimeoutMs: "number" } },
    {
      key: "permission",
      scalarFields: {
        mode: "string",
        autoApproveHighRisk: "boolean",
        allowMediumRiskInAuto: "boolean",
      },
      stringArrayFields: ["allowedTools", "disallowedTools"],
    },
    {
      key: "features",
      scalarFields: {
        compact: "boolean",
        rewind: "boolean",
        subagent: "boolean",
        memory: "boolean",
        skill: "boolean",
        mcp: "boolean",
      },
    },
    { key: "memory", scalarFields: { use: "boolean" } },
    {
      key: "plugins",
      scalarFields: { enabled: "boolean" },
      stringArrayFields: ["suppressedBuiltins"],
      booleanMapFields: ["enabledPlugins"],
    },
    {
      key: "skills",
      scalarFields: {
        enabled: "boolean",
        includeInstructions: "boolean",
        metadataBudget: "number",
      },
    },
    { key: "logging", scalarFields: { level: "string", format: "string" } },
    { key: "ui", scalarFields: { locale: "string", theme: "string" } },
    { key: "toolConcurrency", scalarFields: { maxConcurrency: "number" } },
    {
      key: "modelAnomalyGuard",
      scalarFields: {
        toolCallWarningThreshold: "number",
        repeatedToolCallWarningThreshold: "number",
        maxBudgetWarningsPerTurn: "number",
      },
    },
  ];
  for (const sectionDefinition of sections) {
    const section = pickSafeSection(
      parsed[sectionDefinition.key],
      sectionDefinition.scalarFields,
      sectionDefinition.stringArrayFields,
      sectionDefinition.booleanMapFields,
    );
    if (section) projection[sectionDefinition.key] = section;
  }
  return redactFeedbackText(JSON.stringify(projection, null, 2), { diagnostic: true });
}

function sanitizeCliMemory(text: string): string | null {
  try {
    const record = sanitizeCliMemoryDiagnostic(JSON.parse(text));
    return record ? JSON.stringify(record) + "\n" : null;
  } catch {
    return null;
  }
}

function sanitizeDiagnosticLog(text: string): string {
  // stderr as a whole is sensitive text and general desensitization cannot be relaxed. Only project bounded error evidence from existing exception exit logging.
  const projected = text
    .split(/\r?\n/)
    .map((line) => {
      const match = line.match(
        /^(\[\d{4}-\d{2}-\d{2}[ T][^\]]+\] \[error\].*?PixCode agent process exited unexpectedly[^{}]*)(\{.*\})$/,
      );
      if (!match) return line;
      try {
        const record: unknown = JSON.parse(match[2]!);
        if (!isRecord(record) || !isRecord(record.stderr) || !Array.isArray(record.stderr.tail))
          return line;
        if (
          record.code !== null &&
          (typeof record.code !== "number" || !Number.isFinite(record.code))
        )
          return line;
        if (record.signal !== null && typeof record.signal !== "string") return line;
        const stderrTail = record.stderr.tail
          .slice(-20)
          .filter((value): value is string => typeof value === "string")
          .map((value) => value.slice(0, 1000))
          // Only error headers and standard stack frames are recognized; unknown text does not enter the safe projection.
          .flatMap((value) => {
            // Naked address prefixes also match dates and numbers; only the real Windows symbol+offset is reconstructed, the additional text is discarded.
            const nativeFrame = value.match(
              /^([ \t]*\d+:[ \t]*[0-9a-f]{16}[ \t]+)([A-Za-z_$~][\w:$~<>.]*\+\d+)(?=[ \t\r]|$)/i,
            );
            if (nativeFrame) return [nativeFrame[1]! + nativeFrame[2]!];
            return /^(?:FATAL ERROR:|(?:[A-Za-z_$][\w$]*Error|Error):|\s+at\s+|[ \t]*\d+:[ \t]*0x[0-9a-f]+(?=[ \t]|$))/i.test(
              value,
            )
              ? [value]
              : [];
          });
        const agentCrash = parseAgentProcessExitDiagnostic({
          exitCode: record.code as number | null,
          signal: record.signal as string | null,
          stderrTail,
          workspacePath: "",
        });
        // The error header is often followed by context such as token=...; the general rule is to delete the entire line. Discard the additional fields first,
        // Go through full desensitization again, retaining the error prefix; no exceptions are made for the original stderr or unknown body.
        const withoutContext = (value: string) =>
          value.replace(/(^|[ \t]+)["']?[\w.-]+["']?[ \t]*(?:=|:[ \t]+)[^\r\n]*/g, "$1[REDACTED]");
        // Originally, when fields were stripped from the entire stack, ERROR:, numbered frames, and subsequent error headers would be accidentally deleted, and \s would also swallow newlines.
        // The structure prefix is ​​protected line by line and only the error summary is processed; the stack frame is continued to be completely desensitized below and cannot be truncated by the key value field.
        const errorStack = agentCrash.errorStack
          .split(/\r?\n/)
          .map((line) => {
            const header = line.match(
              /^((?:FATAL ERROR|[A-Za-z_$][\w$]*Error|Error):[ \t]*)(.*)$/i,
            );
            return header ? header[1] + withoutContext(header[2]!) : line;
          })
          .join("\n");
        return (
          match[1] +
          JSON.stringify({
            ...record,
            // The original stderr is only used for the safe projection above; delete it first to avoid the escaped quotes in it being text desensitized and corrupting the JSON.
            stderr: "[REDACTED]",
            agentCrash: {
              ...agentCrash,
              errorMessage: withoutContext(agentCrash.errorMessage),
              errorStack,
            },
          })
        );
      } catch {
        return line;
      }
    })
    .join("\n");
  return redactFeedbackText(projected, { diagnostic: true });
}

/** The only archive entrance for feedback uploading: whitelist sources, bounded reading, and prohibition of original text disclosure when it cannot be safely decoded. */
export async function createFeedbackDiagnosticArchive(options: {
  sources: readonly FeedbackLogSource[];
  outputRootDir: string;
  now?: () => Date;
  maxTotalBytes?: number;
  onProgress?: (event: { processedBytes: number; totalBytes: number }) => void;
}): Promise<{ path: string; size: number }> {
  const now = options.now?.() ?? new Date();
  // Filter files according to the local natural day; the next day's zero o'clock is calculated by the calendar and is compatible with the 23/25 hour day of daylight saving time.
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const isToday = (mtimeMs: number) => mtimeMs >= dayStart && mtimeMs < dayEnd;
  await mkdir(options.outputRootDir, { recursive: true });
  const outputDir = await mkdtemp(join(options.outputRootDir, "archive-"));
  const path = join(outputDir, "pixcode-diagnostic-logs.zip");
  const entries: Array<{ name: string; data: Buffer }> = [];
  const skippedLogFilesByReason: Record<string, number> = {};
  const skipLogFile = (reason: string) => {
    skippedLogFilesByReason[reason] = (skippedLogFilesByReason[reason] ?? 0) + 1;
  };
  let truncatedLogFiles = 0;
  let totalBytes = 0;
  let visited = 0;
  const budget = Math.min(options.maxTotalBytes ?? MAX_TOTAL_BYTES, MAX_TOTAL_BYTES);
  try {
    options.onProgress?.({ processedBytes: 0, totalBytes: 0 });
    // Reserve a read and traverse budget for each actual source to avoid crowding out CLI evidence with the first large log.
    const availableSources = await Promise.all(
      options.sources.map(async (source) => {
        // A directory that does not exist has no diagnostic data and no budget is reserved for it; the root directory itself is still rejected as a link.
        const root = await realpath(source.directory).catch(() => null);
        return root && (await lstat(source.directory).catch(() => null))?.isDirectory()
          ? { ...source, root }
          : undefined;
      }),
    );
    const sources = availableSources
      .filter((source) => source !== undefined)
      .sort(
        (a, b) =>
          Number(b.contentPolicy === "cli-memory") - Number(a.contentPolicy === "cli-memory") ||
          Number(Boolean(b.includeFileNames || b.exitLogsOnly)) -
            Number(Boolean(a.includeFileNames || a.exitLogsOnly)),
      );
    for (const [sourceIndex, source] of sources.entries()) {
      const { root } = source;
      const remainingSources = sources.length - sourceIndex;
      const sourceByteLimit = totalBytes + Math.floor((budget - totalBytes) / remainingSources);
      const sourceVisitLimit = visited + Math.floor((2000 - visited) / remainingSources);
      let memoryFiles = 0;
      const walk = async (directory: string, prefix: string, depth: number): Promise<void> => {
        if (depth > 4 || visited >= sourceVisitLimit) return;
        const names = await readdir(directory, { withFileTypes: true }).catch(() => []);
        for (const entry of names.sort((a, b) => a.name.localeCompare(b.name))) {
          if (visited >= sourceVisitLimit) return;
          visited += 1;
          if (entry.isSymbolicLink()) continue;
          const absolutePath = join(directory, entry.name);
          const name = posix.join(prefix, entry.name);
          const isExplicitFileSource = source.includeFileNames !== undefined;
          if (
            entry.isDirectory() &&
            !source.exitLogsOnly &&
            !isExplicitFileSource &&
            source.contentPolicy !== "cli-memory"
          ) {
            await walk(absolutePath, name, depth + 1);
            continue;
          }
          if (
            !entry.isFile() ||
            (isExplicitFileSource
              ? !source.includeFileNames!.includes(entry.name)
              : !(source.exitLogsOnly
                  ? entry.name.endsWith(".exit.log")
                  : /(?:\.log(?:\.\d+)?|\.jsonl|\.ndjson)$/i.test(entry.name)))
          )
            continue;
          if (
            source.contentPolicy === "cli-memory" &&
            (!CLI_MEMORY_FILE_PATTERN.test(entry.name) || memoryFiles >= CLI_MEMORY_MAX_FILES)
          )
            continue;
          if ((await realpath(absolutePath).catch(() => null)) !== absolutePath) {
            skipLogFile("unsafe-path");
            continue;
          }
          const info = await lstat(absolutePath).catch(() => null);
          const metadataFailure = !info?.isFile()
            ? "not-regular-file"
            : info.nlink !== 1
              ? "hard-link"
              : source.onlyCurrentDay !== false && !isToday(info.mtimeMs)
                ? "not-current-day"
                : null;
          if (metadataFailure || !info) {
            skipLogFile(metadataFailure ?? "not-regular-file");
            continue;
          }
          // O_NOFOLLOW prevents the file from being replaced with a link after checking; press the inode after opening to check again.
          const handle = await open(
            absolutePath,
            constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
          ).catch(() => null);
          if (!handle) {
            skipLogFile("open-failed");
            continue;
          }
          try {
            const opened = await handle.stat();
            if (
              !opened.isFile() ||
              opened.nlink !== 1 ||
              opened.ino !== info.ino ||
              opened.dev !== info.dev ||
              (source.onlyCurrentDay !== false && !isToday(opened.mtimeMs))
            ) {
              skipLogFile("opened-file-policy");
              continue;
            }
            const fileLimit =
              source.contentPolicy === "cli-memory" ? CLI_MEMORY_MAX_FILE_BYTES : MAX_FILE_BYTES;
            const limit = Math.min(fileLimit, sourceByteLimit - totalBytes);
            if (
              limit <= 0 ||
              ((source.contentPolicy === "cli-config" || source.contentPolicy === "cli-memory") &&
                opened.size > limit)
            ) {
              skipLogFile(
                limit >= fileLimit
                  ? "file-size-limit"
                  : sourceByteLimit < budget
                    ? "source-size-limit"
                    : "total-size-limit",
              );
              continue;
            }
            // When the master log often exceeds the upper limit, the entire copy will be skipped and update errors will be lost. Fix the end of this snapshot and read the end according to the remaining budget.
            // The configuration must still be fully projected; appending does not change the selected window, and short reads are still skipped to avoid mixing in subsequent writes or half data.
            let offset = Math.max(0, opened.size - limit);
            let encoding: ReturnType<typeof diagnosticEncoding> = "utf-8";
            if (offset > 0) {
              const header = Buffer.alloc(2);
              await handle.read(header, 0, 2, 0);
              encoding = diagnosticEncoding(header);
              if (encoding !== "utf-8" && offset % 2 !== 0) offset += 1;
            }
            const bytes = Buffer.alloc(opened.size - offset);
            let length = 0;
            while (length < bytes.length) {
              const read = await handle.read(bytes, length, bytes.length - length, offset + length);
              if (!read.bytesRead) break;
              length += read.bytesRead;
            }
            if (length !== bytes.length) {
              skipLogFile("short-read");
              continue;
            }
            const text =
              offset > 0
                ? decodeDiagnosticTail(bytes, encoding, /\.(?:jsonl|ndjson)$/i.test(name))
                : decodeDiagnosticLog(bytes);
            if (text === null) {
              skipLogFile("unsupported-text");
              continue;
            }
            if (offset > 0 && !text) {
              skipLogFile("no-complete-record");
              continue;
            }
            const sanitizedText =
              source.contentPolicy === "cli-memory"
                ? sanitizeCliMemory(text)
                : source.contentPolicy === "cli-config"
                  ? sanitizeCliConfig(text)
                  : sanitizeDiagnosticLog(text);
            if (sanitizedText === null) {
              skipLogFile(
                source.contentPolicy === "cli-memory"
                  ? "invalid-memory-diagnostic"
                  : "invalid-config",
              );
              continue;
            }
            let data = Buffer.from(sanitizedText);
            const outputTruncated =
              data.length > limit &&
              source.contentPolicy !== "cli-config" &&
              source.contentPolicy !== "cli-memory";
            if (outputTruncated) {
              // The desensitization mark may be longer than the original value; the desensitized content still retains the end of the complete line, and the entire log can no longer be lost due to expansion.
              const boundary = data.indexOf(10, data.length - limit - 1);
              if (boundary >= 0) data = data.subarray(boundary + 1);
            }
            if (!data.length || data.length > limit) {
              skipLogFile("redacted-size-limit");
              continue;
            }
            if (source.contentPolicy === "cli-memory") memoryFiles += 1;
            entries.push({ name, data });
            if (offset > 0 || outputTruncated) truncatedLogFiles += 1;
            totalBytes += Math.max(length, data.length);
          } finally {
            await handle.close();
          }
        }
      };
      await walk(root, source.archivePrefix, 0);
    }
    const zip = new ZipFile();
    const output = createWriteStream(path, { mode: 0o600 });
    // The pipeline monitors ZIP and output errors at the same time, and cleans the directory if it fails.
    const writing = pipeline(zip.outputStream, output);
    for (const entry of entries) zip.addBuffer(entry.data, entry.name);
    zip.addBuffer(
      Buffer.from(
        [
          "PixCode diagnostic logs",
          `timestamp: ${now.toISOString()}`,
          `appVersion: ${PIXCODE_VERSION}`,
          `commit: ${PIXCODE_COMMIT}`,
          `node: ${process.version}`,
          `os: ${platform()} ${release()} (${arch()})`,
          `includedLogFiles: ${entries.length}`,
          `truncatedLogFiles: ${truncatedLogFiles}`,
          `skippedLogFiles: ${Object.values(skippedLogFilesByReason).reduce((sum, count) => sum + count, 0)}`,
          `skippedLogFilesByReason: ${JSON.stringify(skippedLogFilesByReason)}`,
          "Scope: diagnostic text logs modified today (oversized logs retain complete tail records), bounded CLI memory evidence and a non-sensitive CLI config projection; credentials and payloads redacted.",
        ].join("\n"),
      ),
      "about.txt",
    );
    zip.end();
    await writing;
    const { size } = await stat(path);
    options.onProgress?.({ processedBytes: size, totalBytes: size });
    return { path, size };
  } catch (error) {
    await rm(outputDir, { recursive: true, force: true });
    throw error;
  }
}
