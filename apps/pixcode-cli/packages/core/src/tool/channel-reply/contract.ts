import type { ToolEntry } from "../types.js";
export { channelReplyPartsSchema, channelReplyResultSchema } from "@pixcode/shared";

/** Reuse the original tool entrance; the handler and Host port are still responsible for input binding, sending, cancellation and errors. */
export type ChannelReplyTool = ToolEntry;
