// Trims session/read when contentProfile="index".
// Background: task index reads each session on turn complete / title change / visibility change;
// full history can reach ~15MB per line, saturating host stdio and JSON parsing, while index only needs
// title / searchableText / hasUserVisibleContent / status / model.
// Strip only large payload fields never read by those derivations, preserving message/part counts, order, ids, types,
// and metadata so visibility and projection match full snapshots (spec: docs/task/task-sqlite-index.md "Index read profile").
// Cannot use messageLimit because searchableText takes the first 200K chars and title fallback uses the first real user input.
import type { PixCodeSessionStateSnapshot } from "./pixcode-protocol/index.js";
import type {
  PixCodeMessagePart,
  PixCodeMessageWithParts,
} from "./pixcode-protocol-legacy-types.js";

export type PixCodeSessionContentProfile = "full" | "index";

const ELIDED_DATA_URL = "data:,";

function elidePartForIndex(part: PixCodeMessagePart): PixCodeMessagePart {
  switch (part.type) {
    case "reasoning":
      return part.text ? { ...part, text: "" } : part;
    case "file":
      return part.url.startsWith("data:") && part.url !== ELIDED_DATA_URL
        ? { ...part, url: ELIDED_DATA_URL }
        : part;
    case "tool": {
      const state = part.state;
      switch (state.status) {
        case "pending":
          return { ...part, state: { ...state, input: {}, raw: "" } };
        case "running":
          return {
            ...part,
            state: { ...state, input: {}, ...(state.metadata ? { metadata: {} } : {}) },
          };
        case "completed":
          return { ...part, state: { ...state, input: {}, output: "", metadata: {} } };
        case "error":
          return {
            ...part,
            state: { ...state, input: {}, error: "", ...(state.metadata ? { metadata: {} } : {}) },
          };
        default:
          return part;
      }
    }
    default:
      return part;
  }
}

function elideMessageForIndex(message: PixCodeMessageWithParts): PixCodeMessageWithParts {
  let changed = false;
  const parts = message.parts.map((part) => {
    const next = elidePartForIndex(part);
    if (next !== part) changed = true;
    return next;
  });
  return changed ? { ...message, parts } : message;
}

/** Build a lightweight snapshot for task index without mutating input (CLI messages may come from shared cache). */
export function elideSessionSnapshotForIndex<T extends PixCodeSessionStateSnapshot>(
  snapshot: T,
): T {
  return { ...snapshot, messages: snapshot.messages.map(elideMessageForIndex) };
}
