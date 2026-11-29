/**
 * v4 command ack observability: renderer logs are turned off entirely under production builds (see ui/logger.ts),
 * e2e/on-site troubleshooting requires a probe-enabled port. Here the ack summary of each command is written into the window
 * Bounded ring buffer (debugging surface with the same caliber as __pixcodeSessionStoreE2E), does not contain heavy payloads such as message text.
 */
export interface V4CommandAckSummary {
  type: string;
  status: string;
  reasonCode?: string;
  revisionAtDecision?: number;
  at: number;
}

const MAX_ACK_ENTRIES = 50;

type V4AckDebugWindow = Window & {
  __pixcodeV4CommandAcksE2E?: V4CommandAckSummary[];
};

export function recordV4CommandAck(summary: V4CommandAckSummary): void {
  if (typeof window === "undefined") return;
  const host = window as V4AckDebugWindow;
  const buffer = (host.__pixcodeV4CommandAcksE2E ??= []);
  buffer.push(summary);
  if (buffer.length > MAX_ACK_ENTRIES) {
    buffer.splice(0, buffer.length - MAX_ACK_ENTRIES);
  }
}
