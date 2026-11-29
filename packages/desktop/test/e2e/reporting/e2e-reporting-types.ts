export interface ProcessMetricSample {
  capturedAt: string;
  workerId: string;
  specs: string[];
  mainPid: number;
  windows: Array<{
    id: number;
    title: string;
    visible: boolean;
    url: string;
    pid: number;
  }>;
  metrics: Array<{
    pid: number;
    type: string;
    name?: string;
    serviceName?: string;
    cpuPercent: number;
    idleWakeupsPerSecond: number;
    memoryWorkingSetKb: number;
    memoryPeakWorkingSetKb: number;
    memoryPrivateBytes?: number;
  }>;
}

export type ErrorCategory = "assertion" | "timeout" | "crash" | "infra" | "unknown";

export type E2ELifecyclePhase =
  | "prepare"
  // onPrepare substep (docs/testing/conversation-session-automatic-e2e-ci.md "Preparation Phase Timing").
  | "prepare:desktop-build"
  | "prepare:agent-build"
  | "prepare:remote-release"
  | "prepare:plugin-cache"
  | "worker"
  | "before-session"
  | "before"
  | "before-suite"
  | "after"
  | "after-session"
  | "complete";

export interface E2ELifecycleEvent {
  cid?: string;
  completedAt: string;
  durationMs: number;
  error?: string;
  phase: E2ELifecyclePhase;
  specs: string[];
  startedAt: string;
  status?: "failed" | "passed";
}

export interface E2ELifecyclePhaseSummary {
  count: number;
  p50Ms: number;
  p95Ms: number;
  totalMs: number;
}

export interface E2ELifecycleSummary {
  byPhase: Partial<Record<E2ELifecyclePhase, E2ELifecyclePhaseSummary>>;
}

export interface TestResultLine {
  capturedAt: string;
  file?: string;
  fullTitle: string;
  title: string;
  passed: boolean;
  status: string;
  durationMs: number;
  error?: string;
  retryIndex?: number;
  retryLimit?: number;
  passedOnRetry?: boolean;
  errorCategory?: ErrorCategory;
  errorStack?: string;
  collectionErrors?: string[];
  failureArtifacts?: {
    caseId: string;
    caseManifest: string;
    collectionErrors?: string[];
    logsIndex: string;
    retryIndex: number;
    video?: string;
    workerId: string;
  };
  featureArea?: string;
}

export interface CIMetadata {
  provider: "gitlab";
  pipelineId?: string;
  jobId?: string;
  jobName?: string;
  commitSha?: string;
  branch?: string;
  mrIid?: string;
  /** To spell MR link, use: `<projectUrl>/-/merge_requests/<mrIid>`. */
  projectUrl?: string;
  triggeredBy?: string;
  queuedAt?: string;
  startedAt?: string;
  runnerDescription?: string;
}

/** The running scope of the job declared with PIXCODE_E2E_RUN_SCOPE; combined with the platform to form the reported run_type. */
export type E2ERunScope = "full" | "incremental";

export interface VersionsMetadata {
  electron?: string;
  chromium?: string;
  chromedriver?: string;
  wdio?: string;
}

export interface OSMetadata {
  name?: string;
  version?: string;
  /** Windows product name (os.version(), such as "Windows 11 Pro"); the source of the multidimensional table windows_version. */
  description?: string;
  displayServer?: string;
  scaleFactor?: number;
}

export interface StabilityMetrics {
  passRate: number;
  firstTimePassRate: number;
  flakyCount: number;
  flakyRate: number;
  infraFailureCount: number;
  infraFailureRate: number;
}

export interface TimingMetrics {
  totalDurationMs: number;
  queueTimeMs?: number;
  caseDurationP50Ms: number;
  caseDurationP95Ms: number;
  slowestCases: Array<{ fullTitle: string; durationMs: number }>;
}

export interface FailureBreakdown {
  assertion: number;
  timeout: number;
  crash: number;
  infra: number;
  unknown: number;
}
