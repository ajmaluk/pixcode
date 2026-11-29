export interface IntranetProbeTcpTarget {
  /** Unique target ID; defaults to `host:port` when omitted. */
  id?: string;
  kind?: "tcp";
  host: string;
  /** Default 22 (SSH). */
  port?: number;
  /** Single probe timeout, default 800ms. */
  timeoutMs?: number;
}

export interface IntranetProbeServiceTarget {
  /** Unique target ID; defaults to `url` when omitted. */
  id?: string;
  kind: "service";
  /** Intranet probe service URL, e.g. provided by caller via `.env`. */
  url: string;
  /** Expected marker returned by service (optional). */
  expectedMarker?: string;
  /** Simple token (optional); sent in `x-pixcode-intranet-token` header. */
  token?: string;
  /** Single probe timeout, default 800ms. */
  timeoutMs?: number;
}

export type IntranetProbeTarget = IntranetProbeTcpTarget | IntranetProbeServiceTarget;

export interface IntranetProbeRequest {
  targets: IntranetProbeTarget[];
  /** Max retries per target, default 2, range [1, 3]. */
  attempts?: number;
  /**
   * Number of reachable targets required to consider the host on the intranet.
   * Default 1 (any target reachable).
   */
  requiredSuccessCount?: number;
}

export interface IntranetProbeTcpTargetResult {
  targetId: string;
  kind: "tcp";
  host: string;
  port: number;
  reachable: boolean;
  /** Actual attempt count. */
  attemptCount: number;
  /** Latency in ms when reachable, or `null` when unreachable. */
  latencyMs: number | null;
  /** Last failure reason. */
  error?: string;
}

export interface IntranetProbeServiceTargetResult {
  targetId: string;
  kind: "service";
  url: string;
  reachable: boolean;
  /** Actual attempt count. */
  attemptCount: number;
  /** Latency in ms when reachable, or `null` when unreachable. */
  latencyMs: number | null;
  /** Marker returned by service (if any). */
  marker?: string;
  /** Last failure reason. */
  error?: string;
}

export type IntranetProbeTargetResult =
  | IntranetProbeTcpTargetResult
  | IntranetProbeServiceTargetResult;

export interface IntranetProbeResult {
  /** Final intranet determination. */
  isIntranet: boolean;
  /** Number of targets reached. */
  reachedTargetCount: number;
  /** Decision threshold. */
  requiredSuccessCount: number;
  /** Total number of probed targets. */
  totalTargets: number;
  /** Timestamp (ms). */
  checkedAt: number;
  /** Current probe strategy. */
  strategy: "tcp-connect" | "service-http" | "mixed";
  results: IntranetProbeTargetResult[];
}

export interface IntranetProbeServiceResponse {
  ok: boolean;
  marker?: string;
}
