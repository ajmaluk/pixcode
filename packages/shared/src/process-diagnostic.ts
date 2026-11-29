import { z } from "zod";

// During early startup or protocol failures when stdout is not yet available, process diagnostics use a separate single-line stderr contract.
export const PIXCODE_PROCESS_DIAGNOSTIC_PREFIX = "[pixcode-process-exception] ";
export const PIXCODE_PROCESS_DIAGNOSTIC_NAME_MAX_CHARS = 128;
export const PIXCODE_PROCESS_DIAGNOSTIC_MESSAGE_MAX_CHARS = 4_000;
export const PIXCODE_PROCESS_DIAGNOSTIC_STACK_MAX_CHARS = 16_000;
export const PIXCODE_PROCESS_DIAGNOSTIC_MAX_LINE_CHARS = 128 * 1024;
export const PIXCODE_AGENT_LIFECYCLE_LOG_MARKER = "[pixcode-agent-lifecycle-reported]";

const processErrorKindSchema = z.enum(["uncaughtException", "unhandledRejection"]);
export const pixcodeProcessDiagnosticSchema = z
  .object({
    version: z.literal(1),
    errorId: z.uuid(),
    kind: processErrorKindSchema,
    origin: processErrorKindSchema,
    name: z.string().min(1).max(PIXCODE_PROCESS_DIAGNOSTIC_NAME_MAX_CHARS),
    message: z.string().max(PIXCODE_PROCESS_DIAGNOSTIC_MESSAGE_MAX_CHARS),
    stack: z.string().max(PIXCODE_PROCESS_DIAGNOSTIC_STACK_MAX_CHARS).optional(),
    occurredAt: z.number().int().nonnegative(),
  })
  .strict();
export type PixCodeProcessDiagnostic = z.infer<typeof pixcodeProcessDiagnosticSchema>;

export function parsePixCodeProcessDiagnostic(line: string): PixCodeProcessDiagnostic | undefined {
  if (
    !line.startsWith(PIXCODE_PROCESS_DIAGNOSTIC_PREFIX) ||
    line.length > PIXCODE_PROCESS_DIAGNOSTIC_MAX_LINE_CHARS
  ) {
    return undefined;
  }
  try {
    const result = pixcodeProcessDiagnosticSchema.safeParse(
      JSON.parse(line.slice(PIXCODE_PROCESS_DIAGNOSTIC_PREFIX.length)),
    );
    return result.success ? result.data : undefined;
  } catch {
    // The diagnostic side-channel must not interrupt business protocol or exit handling due to a malformed frame.
    return undefined;
  }
}
