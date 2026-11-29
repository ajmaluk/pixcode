import { pixcodeProtocolMethods } from "@pixcode/shared";
import type { PixCodeProtocolAgentServer } from "../../src/pixcode-protocol/server.js";

/**
 * Fake Host responds to session/readReplyLanguage, and the result is the same as a Host that does not set the reply language (language: null, no language announcement is sent).
 * The real Host will always respond to the request immediately; when the fake Host that only responds to the methods it cares about does not respond,
 * Every time the CLI collects input attachments, it has to wait until the request times out, and the use case will be slowed down or even time out.
 */
export function answerReplyLanguageRequest(
  server: Pick<PixCodeProtocolAgentServer, "handleMessage">,
  message: { id?: unknown; method?: unknown },
): boolean {
  if (message.method !== pixcodeProtocolMethods.sessionReadReplyLanguage) return false;
  if (typeof message.id !== "string" && typeof message.id !== "number") return false;
  void server.handleMessage({ id: message.id, result: { language: null } });
  return true;
}
