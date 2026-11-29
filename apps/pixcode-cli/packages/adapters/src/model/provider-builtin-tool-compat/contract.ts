/**
 * Provider's built-in tool line protocol-compatible public entrance (docs/design/v2/model/anthropic-stream-compat.md
 * "Provider built-in tool for multi-round playback"). Only called by anthropic-stream-compat on Anthropic fetch boundaries.
 */
export {
  PROVIDER_BUILTIN_TOOL_SERVER_NAME,
  ProviderBuiltinToolStreamRewriter,
  rewriteProviderBuiltinToolContent,
} from "./compat.js";
export type { SseFrame } from "./compat.js";
