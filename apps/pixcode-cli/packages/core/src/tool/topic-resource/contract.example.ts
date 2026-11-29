import type { ToolRegistry } from "../registry.js";
import { readTopicResourceToolEntry } from "../handlers/read-topic-resource.js";
import type { ReadTopicResourceInput } from "./contract.js";

/** Only registered at runtime where topicResourcePort is injected; the resource index object is taken as input as is. */
export function exampleReadTopicResource(
  registry: Pick<ToolRegistry, "register">,
): ReadTopicResourceInput {
  registry.register(readTopicResourceToolEntry);
  return { inputId: "input-a", messageId: "om_archive", index: 0 };
}
