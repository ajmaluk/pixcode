export type SkillScope = "workspace" | "user" | "plugin";

export interface SkillMetadata {
  slug?: string;
  version?: string;
  ownerId?: string;
  publishedAt?: number;
}

export interface SkillSummary {
  id: string;
  name: string;
  description: string;
  body: string;
  path: string;
  /**
   * Original SKILL.md path matched during discovery (before realpath resolution).
   * For symlink-imported skills, `path` is the realpath-resolved target file, while `sourcePath` points to the link itself under `~/.pixcode/skills/<name>`;
   * deletion must use `sourcePath` so only the link is removed without touching the target. For regular skills, this equals `path`.
   */
  sourcePath?: string;
  scope: SkillScope;
  enabled: boolean;
  /** Source plugin name when scope is plugin; omitted for other scopes. */
  pluginName?: string;
  /** Full source plugin ID (`name@marketplace`) when scope is plugin; optional in legacy payloads. */
  pluginId?: string;
  metadata?: SkillMetadata;
}

export interface SkillsCapability {
  userScopeAvailable: boolean;
  userScopeReason?: "desktop_only";
}

export type SkillDiagnosticSeverity = "warning" | "error";

/** Keep in sync with pixcode-cli `SkillDiagnosticCode`. Update apps/pixcode-cli/packages/contracts/src/skills/index.ts together when changing. */
export type SkillDiagnosticCode =
  | "skill_root_not_found"
  | "skill_scan_failed"
  | "skill_read_failed"
  | "skill_missing_frontmatter"
  | "skill_invalid_frontmatter"
  | "skill_missing_name"
  | "skill_invalid_name"
  | "skill_missing_description"
  | "skill_description_too_long"
  | "skill_unknown_frontmatter"
  | "skill_duplicate_name"
  | "skill_too_large"
  | "skill_not_found";

export interface SkillDiagnostic {
  code: SkillDiagnosticCode;
  severity: SkillDiagnosticSeverity;
  message: string;
  path?: string;
  skillName?: string;
}

export interface SkillsListResult {
  skills: SkillSummary[];
  capability: SkillsCapability;
  diagnostics: SkillDiagnostic[];
}

export interface SkillsPromptContext {
  prompt: string;
  activatedSkillNames: string[];
}
