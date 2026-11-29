import { parseAgentProcessExitDiagnostic, type AgentCrashDiagnostic } from "./contract.js";

// Windows system commit limit exhausted: exit code determines the category directly, while stderr is kept only in errorStack.
export const nativeOutOfMemoryExample: AgentCrashDiagnostic = parseAgentProcessExitDiagnostic({
  exitCode: 0xe0000008,
  signal: null,
  stderrTail: ["    server: 'example',", "  responseStatus: 429,", "}"],
  workspacePath: "/Users/dev/project",
});
