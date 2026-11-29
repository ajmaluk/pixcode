import type { Locale } from "./protocol.js";
export type FeedbackTicketType = "bug" | "usage" | "feature" | "performance";

// Feedback status, module, and severity values are part of the feedback backend wire contract and are
// stored in Chinese; renaming them would orphan existing tickets, so the literals stay as-is.
export type FeedbackTicketStatus =
  | "已提交"
  | "信息不足"
  | "已采纳"
  | "答复关闭"
  | "已归档"
  | "已拒绝"
  | "开发中"
  | "已解决"
  | "已上线";

export type FeedbackAttachmentKind = "log" | "image" | "other";

export type FeedbackTicketModule =
  | "Plugin / MCP"
  | "Agent任务执行失败"
  | "模型配置 / API Key"
  | "模型调用报错"
  | "权限 / 配置保存"
  | "SSH连接失败"
  | "WSL连接失败"
  | "UI布局 / 交互"
  | "模型响应慢 / 额度"
  | "崩溃 / Internal Error"
  | "文档 / 使用咨询"
  | "其它";

export type FeedbackTicketFramework = "pixcode-agent";

/**
 * UI layer Select does not allow empty strings as optional values ​​(Radix will throw an error),
 * Here a sentinel is provided for "unspecified"; it will be converted to undefined before submitting the work order.
 */
export const FEEDBACK_FRAMEWORK_NONE = "none" as const;
export type FeedbackTicketFrameworkSelectValue =
  | FeedbackTicketFramework
  | typeof FEEDBACK_FRAMEWORK_NONE;

export type FeedbackTicketSeverity = "P1-高" | "P2-中" | "P3-低";

export interface FeedbackReporter {
  user_id?: string;
  username?: string;
  display_name?: string;
}

export interface FeedbackDeviceInfo {
  appVersion?: string;
  buildCommitId?: string;
  buildTime?: string;
  electronVersion?: string;
  nodeVersion?: string;
  osType?: string;
  osPlatform?: string;
  osRelease?: string;
  osVersion?: string;
  osArch?: string;
  /** The current Agent when submitting feedback. Fixed to PixCode Agent in single PixCode Agent mode. */
  agentProvider?: string;
  /** The framework identifier normalized to the feedback platform when submitting feedback is currently fixed to pixcode-agent. */
  agentFramework?: FeedbackTicketFramework;
  /** The original selected value in the current model configuration when submitting feedback. */
  agentModel?: string;
  /** Display name matched from the model list when submitting feedback; fallback to agentModel if not available. */
  agentModelDisplay?: string;
  /** The number of options in the current model list when submitting feedback. */
  agentModelOptionCount?: number;
  /** A preview of the display name of the current model list when submitting feedback, used to troubleshoot the configuration context. */
  agentModelOptionsPreview?: string[];
  hostname?: string;
  deviceMid?: string;
}

export interface CreateFeedbackTicketInput {
  title: string;
  description: string;
  type: FeedbackTicketType;
  severity?: FeedbackTicketSeverity;
  module?: FeedbackTicketModule;
  framework?: FeedbackTicketFramework;
  source?: string;
  reporter?: FeedbackReporter;
  device?: FeedbackDeviceInfo;
  /** The user’s optional contact information (email or other social account) is not required by the backend. */
  contact?: string;
  /** The current interface language is only used for request header transparent transmission and is not written into the back-end work order body. */
  locale?: Locale;
}

export interface FeedbackTicketSummary {
  id: string;
  title: string;
  type: FeedbackTicketType;
  severity?: FeedbackTicketSeverity;
  module?: FeedbackTicketModule;
  status: FeedbackTicketStatus;
  assignee_id?: string | null;
  /** Display name of the current handler (populated by the backend); null if not assigned */
  assignee_display?: string | null;
  /** Reporter display name returned by the backend */
  reporter_display?: string | null;
  /** Whether there have been any new actions since the last time you checked */
  unread?: boolean;
  /** Last user action time */
  last_user_activity_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type FeedbackTicketEventType =
  | "created"
  | "status_changed"
  | "assignee_changed"
  | "staff_replied"
  | "user_replied";

export interface FeedbackTicketEvent {
  id: number;
  type: FeedbackTicketEventType;
  summary: string;
  actor_display_name?: string | null;
  payload?: Record<string, unknown> | null;
  created_at: string;
}

export interface FeedbackAttachment {
  id: number;
  kind: FeedbackAttachmentKind;
  filename: string;
  size: number;
  sha256?: string | null;
  redacted: boolean;
  content_type?: string | null;
  download_url?: string | null;
  preview_url?: string | null;
  created_at: string;
}

export interface FeedbackCommentAttachment {
  id: number;
  filename: string;
  size: number;
  content_type?: string | null;
  download_url?: string | null;
  preview_url?: string | null;
}

export interface FeedbackComment {
  id: number;
  /** Backend message_id, used to add attachments to the message after it is created. */
  message_id?: string;
  author_user_id?: string | null;
  author_display_name?: string | null;
  body: string;
  attachments?: FeedbackCommentAttachment[];
  is_staff: boolean;
  created_at: string;
}

export interface FeedbackTicketDetail extends FeedbackTicketSummary {
  description: string;
  framework?: FeedbackTicketFramework;
  reporter?: FeedbackReporter | null;
  device?: FeedbackDeviceInfo | null;
  attachments: FeedbackAttachment[];
  comments: FeedbackComment[];
  events: FeedbackTicketEvent[];
  lark_record_id?: string | null;
}

export interface FeedbackListQuery {
  mine?: boolean;
  status?: FeedbackTicketStatus;
  type?: FeedbackTicketType;
  offset?: number;
  limit?: number;
}

export interface FeedbackListResult {
  items: FeedbackTicketSummary[];
  total: number;
}

export const FEEDBACK_TICKET_MODULES: FeedbackTicketModule[] = [
  "Plugin / MCP",
  "Agent任务执行失败",
  "模型配置 / API Key",
  "模型调用报错",
  "权限 / 配置保存",
  "SSH连接失败",
  "WSL连接失败",
  "UI布局 / 交互",
  "模型响应慢 / 额度",
  "崩溃 / Internal Error",
  "文档 / 使用咨询",
  "其它",
];

export const FEEDBACK_TICKET_TYPES: { value: FeedbackTicketType; label: string }[] = [
  { value: "bug", label: "Bug Report" },
  { value: "usage", label: "Usage Question" },
  { value: "feature", label: "Feature Suggestion" },
  { value: "performance", label: "Performance Issue" },
];

export const FEEDBACK_TICKET_SEVERITIES: FeedbackTicketSeverity[] = ["P1-高", "P2-中", "P3-低"];

export const DEFAULT_FEEDBACK_TICKET_FRAMEWORK: FeedbackTicketFramework = "pixcode-agent";

export const FEEDBACK_TICKET_FRAMEWORK_OPTIONS: {
  value: FeedbackTicketFramework;
  label: string;
}[] = [{ value: "pixcode-agent", label: "PixCode Agent" }];

/** A complete list including "unspecified" for use in scenarios such as the management end. */
export const FEEDBACK_TICKET_FRAMEWORKS: {
  value: FeedbackTicketFrameworkSelectValue;
  label: string;
}[] = [
  { value: FEEDBACK_FRAMEWORK_NONE, label: "Unspecified" },
  ...FEEDBACK_TICKET_FRAMEWORK_OPTIONS,
];
