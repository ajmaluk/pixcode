// Plugin author usage (docs/plugins/extension-host.md §17.9): import the four entrypoints by package name to get the same types as the host at compile time.
// This file is typechecked with the types package; if any of the four entrypoints fails to re-export, compilation fails.
import type {
  ExtensionContext,
  ExtensionModule,
  ExtensionCapabilityOutput,
} from "@pixcode-dev/plugin-api";
import type { ManifestSlots } from "@pixcode-dev/plugin-api/manifest";
import type { ConversationRow } from "@pixcode-dev/plugin-api/protocol-v4";
import type { SessionActionInput, SessionRowsEvent } from "@pixcode-dev/plugin-api/sessions";

// Top-level manifest slots: an item in the composer status slot that runs a command on click.
export const exampleSlots = {
  "composer.status": [{ id: "rate", target: { command: "showRate" } }],
} satisfies ManifestSlots;

// Write action input matches ctx: requestId is optional and filled in by the extension process.
export const exampleSend: SessionActionInput<"sendToSession"> = {
  sessionId: "sess_example",
  prompt: "Summarize the open sessions.",
};

/** Full rows in row events are v4 ConversationRow. */
export function rowsOf(event: SessionRowsEvent): readonly ConversationRow[] {
  if (event.kind === "reset") return event.rows;
  if (event.kind === "rows") return event.upserted;
  return [];
}

export const exampleExtension: ExtensionModule = {
  activate(ctx: ExtensionContext) {
    ctx.commands.register("showRate", () => undefined);
    ctx.models.onDidGenerate((metrics: ExtensionCapabilityOutput<"models.onDidGenerate">) => {
      ctx.slots.update("rate", { text: `${Math.round(metrics.outputTokensPerSecond)} tok/s` });
    });
  },
};
