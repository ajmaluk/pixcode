import type {
  CapabilityId,
  ExtensionCapabilityInput,
  ExtensionCapabilityOutput,
  ExtensionCapabilityTable,
} from "#src/extension-host/capabilities.js";

// Inputs and outputs for call actions on ctx.sessions (docs/plugins/extension-host.md §17.9, typed package /sessions entry).
// Derived from the capability table so it stays in sync with ctx members; no changes needed here when adding session actions.
// Session references use session-control types directly: pass read references as-is to write actions (§17.6).
export type {
  AppProjectRef,
  AppSessionRef,
  AppWorkspaceRef,
} from "@pixcode/session-control/contracts";

type SessionCallId = {
  [K in CapabilityId]: K extends `sessions.${string}`
    ? ExtensionCapabilityTable[K]["kind"] extends "call"
      ? K
      : never
    : never;
}[CapabilityId];

/** Call action names on `ctx.sessions`: 12 facade actions and `readRows`. */
export type SessionAction = SessionCallId extends `sessions.${infer A}` ? A : never;

/** Example: `SessionActionInput<"createSession">`. For actions with request identity, `requestId` is optional and filled by the extension host. */
export type SessionActionInput<A extends SessionAction> = ExtensionCapabilityInput<
  Extract<SessionCallId, `sessions.${A}`>
>;
export type SessionActionResult<A extends SessionAction> = ExtensionCapabilityOutput<
  Extract<SessionCallId, `sessions.${A}`>
>;
