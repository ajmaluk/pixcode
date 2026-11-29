# Agent Process Exit Diagnostic Contract

Pure function module: takes the Agent runtime's exit code, signal, and stderr tail, and outputs a sanitized
`errorName / errorCode / errorMessage / errorStack / errorFingerprint / diagnosticClass`,
along with an exit reason determinable from the exit code (currently only Windows `0xE0000008` -> `native_out_of_memory`).
Performs no IO and holds no state. Currently called by desktop stability telemetry (`desktopStabilityTelemetry.ts`);
subsequent Host-side unexpected runtime exit notices (`fix/runtime-exit-notice`) also call here instead of maintaining separate rules.
`redactAgentDiagnosticSecrets` defines the credential-masking rules for stderr / error text, shared between services collecting stderr
and desktop main before reporting; idempotent on already-processed text.

See [Agent Process Crash ARMS Reporting](../../../../docs/monitoring/agent-process-crash-arms.md) for rules and fields.
