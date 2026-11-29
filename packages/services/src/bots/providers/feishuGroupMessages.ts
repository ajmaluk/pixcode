import { channelContentText, type ChannelContentPart } from "@pixcode/shared";
function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

// Use bot to receive events, and use app for historical interfaces; previously, mixed use resulted in real robot events being discarded at the entrance.
export function isFeishuBotSender(senderType: string): boolean {
  return senderType === "bot" || senderType === "app";
}

/** Only real mention identities are accepted, and execution cannot be triggered by the display name or the @ word in the text. */
export function readGroupMessage(
  text: string,
  mentions: unknown,
  botOpenId: string,
  senderType: string,
  senderOpenId?: string,
): {
  text: string;
  commandText: string;
  mentionedBot: boolean;
  contentParts?: ChannelContentPart[];
} | null {
  // Robots can participate in connected topics, but their own echoes must be filtered by trusted IDs and cannot use display names.
  if (!botOpenId || (senderType !== "user" && !isFeishuBotSender(senderType))) return null;
  if (isFeishuBotSender(senderType) && (!senderOpenId || senderOpenId === botOpenId)) return null;
  let mentioned = false;
  const tokens = new Map<string, ChannelContentPart>();
  for (const item of Array.isArray(mentions) ? mentions : []) {
    const mention = record(item);
    const id = record(mention?.id)?.open_id;
    const key = mention?.key;
    if (typeof key !== "string" || !key) continue;
    if (id === botOpenId) mentioned = true;
    if (typeof mention?.name === "string" || id === botOpenId) {
      if (typeof id === "string" && /^ou_[a-zA-Z0-9_-]+$/u.test(id))
        tokens.set(key, {
          type: "channelMention",
          refId: `m${tokens.size + 1}`,
          targetId: id,
          idType: "open_id",
          channel: "feishu",
          entityType: "unknown",
          name: typeof mention?.name === "string" && mention.name.trim() ? mention.name : id,
        });
      else tokens.set(key, { type: "text", text: `@${mention.name}` });
    }
  }
  text = text.trim();
  const contentParts: ChannelContentPart[] = [];
  while (text) {
    const next = [...tokens.keys()]
      .map((key) => ({ key, index: text.indexOf(key) }))
      .filter((item) => item.index >= 0)
      .sort((a, b) => a.index - b.index || b.key.length - a.key.length)[0];
    if (!next) {
      contentParts.push({ type: "text", text });
      break;
    }
    if (next.index) contentParts.push({ type: "text", text: text.slice(0, next.index) });
    contentParts.push(tokens.get(next.key)!);
    text = text.slice(next.index + next.key.length);
  }
  while (contentParts[0]?.type === "text") {
    contentParts[0].text = contentParts[0].text.trimStart();
    if (contentParts[0].text) break;
    contentParts.shift();
  }
  while (contentParts.at(-1)?.type === "text") {
    const last = contentParts.at(-1)!;
    if (last.type !== "text") break;
    last.text = last.text.trimEnd();
    if (last.text) break;
    contentParts.pop();
  }
  // The @ itself is part of the original text of the division; only the command copy can strip the initial wake-up tag.
  let commandStart = 0;
  while (commandStart < contentParts.length) {
    const part = contentParts[commandStart]!;
    if (
      (part.type === "text" && !part.text.trim()) ||
      (part.type === "channelMention" && part.targetId === botOpenId)
    )
      commandStart++;
    else break;
  }
  return {
    text: channelContentText(contentParts),
    commandText: channelContentText(contentParts.slice(commandStart)).trim(),
    mentionedBot: mentioned,
    ...(contentParts.some((part) => part.type === "channelMention") ? { contentParts } : {}),
  };
}

export function readGroupMentionText(
  text: string,
  mentions: unknown,
  botOpenId: string,
  senderType: string,
  senderOpenId?: string,
): string | null {
  // Reference preparation must also transparently transmit the identity of the sender, otherwise legitimate robots will be filtered as missing identities.
  const message = readGroupMessage(text, mentions, botOpenId, senderType, senderOpenId);
  return message?.mentionedBot ? message.text : null;
}

/** Only take the visible text of the card, and do not use the button value and approval parameters as another robot's speech. */
export function readGroupCardText(value: unknown): string {
  if (Array.isArray(value)) return value.map(readGroupCardText).filter(Boolean).join("\n");
  const item = record(value);
  if (!item) return "";
  const lines: string[] = [];
  for (const key of ["elements", "body", "header", "title", "text", "content"]) {
    const child = item[key];
    if (typeof child === "string" && (key === "text" || key === "content")) lines.push(child);
    else if (typeof child === "object") lines.push(readGroupCardText(child));
  }
  return lines.filter(Boolean).join("\n");
}

/** interactive is also a common reply carrier; it only identifies operation cards based on the control structure and cannot block them all based on message type. */
export function isGroupControlCard(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(isGroupControlCard);
  const item = record(value);
  if (!item) return false;
  const tag = typeof item.tag === "string" ? item.tag : "";
  if (
    /^(?:button|action|form|input|select(?:_.*)?|multi_select(?:_.*)?|date_picker|time_picker|datetime_picker|picker|checker|overflow)$/u.test(
      tag,
    )
  )
    return true;
  return Object.entries(item).some(([key, child]) => key !== "value" && isGroupControlCard(child));
}

/** The sender ID in the card body may be different from the receiver ID. Use the platform's ordered mentions to restore the local identity. */
export function readGroupConversationCardText(value: unknown, mentions: unknown): string {
  const text = readGroupCardText(value);
  const native = Array.isArray(mentions)
    ? mentions.map(record).filter((item) => typeof item?.key === "string")
    : [];
  const nodes = [...text.matchAll(/<at\s+id=["']?([^\s>"']+)["']?[^>]*>[\s\S]*?<\/at>/gu)];
  let index = 0;
  return text.replace(
    /<at\s+id=["']?([^\s>"']+)["']?[^>]*>[\s\S]*?<\/at>/gu,
    (_node, id: string) => {
      const mention =
        native.find((item) => record(item?.id)?.open_id === id) ??
        (native.length === nodes.length ? native[index] : undefined);
      index++;
      return typeof mention?.key === "string" ? mention.key : "@unknown";
    },
  );
}
