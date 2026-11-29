// ============================================================
// Context Builder Types
// ============================================================

import type {
  EnvInfo,
  Model,
  ModelInputMessage,
  ProjectContext,
  ResolvedUserInstructions,
  SkillLoadOutcome,
  UserInstructionsOptions,
} from "@pixcode/contracts";
import type { AutoCompactPolicyConfig } from "../compact/index.js";
import type { AgentProfile } from "../subagent/profile.js";

export type {
  EnvInfo,
  PackageManager,
  ProjectContext,
  ProjectType,
  ResolvedUserInstructionSource,
  ResolvedUserInstructions,
  UserInstructionsOptions,
} from "@pixcode/contracts";

// -----------------------------------------------
// Context Source
// -----------------------------------------------

export type ContextSource =
  | "cli_prefix" // CLI/Product Identity Prefix
  | "identity" // Agent basic description
  | "env_info" // Environment information (cwd, platform, git repo boolean)
  | "session_context" // git snapshot context
  | "model" // Current execution model identity
  | "tools" // Tool definition
  | "request_user_context" // request-level user context provider-visible combination block
  | "memory" // long term memory read path
  | "current_date" // current date
  | "custom_system_prompt" // Custom stable system body
  | "workflow_actor_identity" // Dynamic workflow subagent identity: contract + persona overlay
  | "subagent_agent_prompt" // Sub-agent exclusive identity/task prompt
  | "subagent_notes" // Sub-agent general operation reminder
  | "dynamic_behavior" // dynamic behavioral boundaries
  | "session_guidance" // Currently available built-in capability guidance
  | "context_management" // Long context management tips
  | "finishing_work" // Closing: Don’t stop when you owe work
  | "memory_notes" // Rules for choosing between memory preservation and note-taking
  | "total_tokens" // Fixed token budget line
  | "desktop_context"; // PixCode Desktop rendering and interaction protocol

export type ContextInjectionTarget = "system" | "meta_user";

export type ContextCacheHint = "stable" | "dynamic";

export type PresentationSurface = "terminal" | "pixcode_desktop";

// -----------------------------------------------
// Context Section
// -----------------------------------------------

export interface ContextSection {
  name: string; // Human-readable section name
  source: ContextSource; // Source identification
  injectionTarget: ContextInjectionTarget; // Injection location
  cacheHint: ContextCacheHint; // Cache stability tips
  chars: number; // Number of characters
  tokens: number; // Estimate the number of tokens
  content: string; // full content
  preview: string; // First 100 characters preview
  /** Per-file chunk of request_user_context; directive change announcements are compared against it. */
  instructionFiles?: InstructionFile[];
}

/** A file block in the command announcement: `Contents of <path> (<type>):`, blank line, body (trimmed). */
export interface InstructionFile {
  path: string;
  type: string;
  body: string;
  /** Sha256 of body; counted once when building the file (createInstructionFile), use it directly for comparison before request. */
  hash: string;
}

export type InstructionRefreshReason = "session_start" | "compaction";

/**
 * context_prefix records the announced files saved in the runtime metadata (not sent to the provider).
 * Those without reason are complete announcements; those with reason are incremental, and files only contain changed or newly added files.
 */
export interface InstructionAnnouncement {
  files: { path: string; type: string; hash: string }[];
  removed?: string[];
  reason?: InstructionRefreshReason;
}

export type ContextMetaUserAttachmentSource = "context_prefix" | "session_context";

export interface ContextMetaUserAttachment {
  source: ContextMetaUserAttachmentSource;
  content: string;
  /** Only context_prefix has: directive files that make up content. */
  files?: InstructionFile[];
}

// -----------------------------------------------
// Context Build Result
// -----------------------------------------------

export interface ContextBuildResult {
  sections: ContextSection[];
  totalChars: number;
  totalTokens: number;
  systemMessages: ModelInputMessage[]; // ContextBuilder only assembles system messages
  metaUserAttachments: ContextMetaUserAttachment[]; // Meta user body not wrapped in <system-reminder>
}

export interface OutputStylePromptConfig {
  name: string;
  prompt: string;
  keepCodingInstructions?: boolean;
}

// -----------------------------------------------
// Context Builder Config
// -----------------------------------------------

export interface ContextBuilderConfig {
  workingDirectory: string;
  additionalDirectories?: readonly string[];
  envInfo: EnvInfo;
  /** The execution object of the current step does not enter the Context Source or persistence environment snapshot. */
  model?: Model;
  /** Whether to execute the model through MCS; when false, Harness rewrites the `<system-reminder>` channel. The default is MCS. */
  midConversationSystem?: boolean;
  presentationSurface?: PresentationSurface;
  genUiOutputDirectory?: string;
  currentDate?: string;
  userInstructions?: ResolvedUserInstructions;
  projectContext?: ProjectContext;
  memoryRoot?: string;
  memoryIndexContent?: string;
  /** Skill directory at the beginning of the session: only determines the skill guide in the system prompt; the list is rendered by the skills_listing collector. */
  skills?: SkillLoadOutcome;
  agentProfiles?: readonly AgentProfile[];
  embeddedSearchEnabled?: boolean;
  customSystemPrompt?: string;
  /**
   * Identity input for dynamic workflow child. Take the third path of the builder when you are there:
   * Base segment (CLI prefix, security row, Harness, memory) + workflow subagent contract + persona overlay,
   * Rather than replacing the entire section like `customSystemPrompt`. Mutually exclusive with `customSystemPrompt`.
   */
  workflowActor?: WorkflowActorContext;
  outputStyle?: OutputStylePromptConfig;
  compact?: AutoCompactPolicyConfig;
  guidanceToolNames?: readonly string[];
  /** Runtime's token budget reminder switch; when turned on, there is a fixed budget line at the end of the system. Off by default. */
  totalTokensReminder?: boolean;
}

/**
 * Identity input for workflow subagent: valid name (anonymous absent), author-written persona system prompt (can be absent).
 * No tool stalls: each subagent has a complete working toolset, and there is only one copy of the contract.
 */
export interface WorkflowActorContext {
  name?: string;
  persona?: string;
}

export type ContextUserInstructionsRequest = UserInstructionsOptions;
