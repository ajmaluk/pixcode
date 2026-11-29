import { modelMessageContentToText } from "@pixcode/contracts";

/** The queue/trace fixture matches responses according to the task body; the original request of the directory is accepted by the agent-listing special test. */
export function withoutAgentListingMessages<T extends { content?: unknown; role?: string }>(
  messages: readonly T[],
): T[] {
  return messages.filter((message) => {
    if (message.role !== "user") return true;
    const text = modelMessageContentToText(message.content as never);
    return !/^<system-reminder>\n(?:Available agent types for the Agent tool:|New agent types are now available for the Agent tool:|The following agent types are no longer available:)/u.test(
      text,
    );
  });
}
