/**
 * The E2E side only reuses Node comparator and does not introduce WDIO globals; the runtime implementation is located in scripts/lib.
 */
export * from "../../../scripts/lib/conversation-telemetry-parity.mjs";
export { auditTelemetryFields } from "../../../scripts/lib/telemetry-field-contract.mjs";
