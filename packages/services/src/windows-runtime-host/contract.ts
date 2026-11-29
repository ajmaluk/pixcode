import type { ChildProcessWithoutNullStreams } from "node:child_process";

export interface WindowsRuntimeHost {
  /** stdio belongs to the CLI; ChildProcess's pid/exit belongs to the native managed program and cannot be used as a CLI identity. */
  readonly child: ChildProcessWithoutNullStreams;
  /** The PID is unknown before the startup handshake is completed, but the caller already owns child and close, so the starting process cannot be missed. */
  readonly runtimePid: number | undefined;
  ready(): Promise<number>;
  /** The caller installs the protocol and lifecycle monitoring before allowing the CLI to start running; repeated calls share results. */
  start(): Promise<void>;
  /** Retain the native 1800ms closing window after EOF; only succeeds after the Job is cleared and the helper exits. If it fails, you can wait again. */
  close(deadlineAtMs: number): Promise<void>;
  /** Root exit is different from clearing the entire job; this event only reports the root life cycle. */
  onRootExit(listener: (code: number | null, signal: NodeJS.Signals | null) => void): void;
}

export interface WindowsRuntimeHostSpawnOptions {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
}
