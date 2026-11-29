// Injection ports for managed worktree services (docs/git/worktree.md §5, §6): git, task line, session command, terminal query,
// Deleting leases is injected here and assembled by node.ts.
import type { CommandAck, CommandEnvelope, CommandKey } from "@pixcode/shared/pixcode-protocol-v4";
import type { GitWorktreeRepo } from "#src/git/managed-worktree/contract.js";
import type { WorktreeRemovalGate } from "#src/managed-worktree-tasks/removal-gate.js";
import type { ProjectRepositoryContract } from "#src/project-storage/contract.js";
import type { ManagedWorktreeWorkspace } from "./contract.js";

export interface ManagedWorktreeCommand extends ManagedWorktreeWorkspace {
  projectId?: string | null;
  envelope: CommandEnvelope;
}

export interface ManagedWorktreeServicePorts {
  /** Whether this Host is a local desktop host; remote Source Server will always be rejected. */
  isLocalHost: boolean;
  repository(): Promise<ProjectRepositoryContract>;
  git: GitWorktreeRepo;
  /** Delete lease and session operation gate; share the same instance with Agent service and Terminal service (§8.3). */
  removalGate: WorktreeRemovalGate;
  runtime: {
    hasTerminalsUnder(path: string): Promise<boolean>;
    /**
     * Request the workspace's CLI to uninstall all resident sessions (session/releaseUnderDirectory) where cwd is located in directory.
     * Session selection and busyness are only determined by the CLI. When any session is busy, it will not be uninstalled. Only use existing CLI processes.
     */
    releaseSessionsUnder(
      target: ManagedWorktreeWorkspace & { directory: string },
    ): Promise<{ released: string[]; busy: string[] }>;
  };
  agent: {
    supportsWorktreeCwd(target: ManagedWorktreeWorkspace): Promise<boolean>;
    /** Send commands as Host trusted identity (allow carrying cwd / worktreeCreation / targetCwd). */
    sendCommand(command: ManagedWorktreeCommand): Promise<CommandAck>;
    /** Query the CLI's decision on the command by commandId (commands/query); when the CLI has no record, it is "unknown". */
    queryCommandResult(
      target: ManagedWorktreeWorkspace & { key: CommandKey },
    ): Promise<CommandAck | "unknown">;
  };
  /** Report when the quantity being created changes (prevention exit matter, §6.4). */
  reportCreatingCount?(count: number): void;
  afterChange?(): Promise<void>;
  now?(): number;
}
