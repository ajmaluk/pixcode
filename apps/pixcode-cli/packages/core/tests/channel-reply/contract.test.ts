import { expect, it } from "vitest";
import { replyToChannelToolEntry } from "../../src/tool/handlers/reply-to-channel.js";
import {
  channelReplyPartsSchema,
  type ChannelReplyTool,
} from "../../src/tool/channel-reply/contract.js";

const entry: ChannelReplyTool = replyToChannelToolEntry;

it("Channel responses are still verified according to strict parameter-by-item contract", () => {
  const parts = [{ type: "text", text: "please confirm" }];
  expect(channelReplyPartsSchema.parse(parts)).toEqual(parts);
  expect(entry.runtimeInputSchema?.safeParse({ parts }).success).toBe(true);
  expect(entry.runtimeInputSchema?.safeParse({ parts, extra: true }).success).toBe(false);
  expect(channelReplyPartsSchema.safeParse([{ type: "mention" }]).success).toBe(false);
});

it("Preserve scheduling properties for delayed exposure and network writes", () => {
  expect(entry.metadata).toMatchObject({
    shouldDefer: true,
    readOnly: false,
    concurrentSafe: false,
    sideEffectScope: "network",
  });
});
