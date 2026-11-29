export interface CliMemoryDiagnostics {
  /** Stop sampling idempotently; do not wait for disk writing and do not change the task life cycle. */
  stop(): void;
}
