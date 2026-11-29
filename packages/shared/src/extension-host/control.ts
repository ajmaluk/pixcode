import { z } from "zod";
import {
  extensionLogEntrySchema,
  extensionLogsSnapshotSchema,
  getExtensionLogsInputSchema,
} from "#src/extension-host/logs.js";

// L0 control plane (docs/plugins/extension-host.md §3.2, §12.1): Main <-> extension process and Main <-> Window Host
// exchange plain messages over `parentPort` solely for lifecycle management. Business data travels over L1 (`channels.ts`), bypassing Main.

const genSchema = z.number().int().positive();

/** Sole owner of extension process state is Main's supervisor. */
export const EXTENSION_HOST_STATES = ["starting", "running", "restarting", "stopped"] as const;
export const extensionHostStatusSchema = z.strictObject({
  state: z.enum(EXTENSION_HOST_STATES),
  /** Current (or soon-to-start) generation. */
  gen: z.number().int().nonnegative(),
  /** Reason for `stopped` / `restarting` (crash, hang, etc.), for display and logging only. */
  reason: z.string().optional(),
});
export type ExtensionHostStatus = z.infer<typeof extensionHostStatusSchema>;

// -- Main -> extension process --
export const mainToExtensionHostMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("extension-host/init"), gen: genSchema }),
  // Carries one MessagePortMain: L1 port connected directly to Window Host.
  z.strictObject({ type: z.literal("extension-host/attach-window"), gen: genSchema }),
  z.strictObject({ type: z.literal("extension-host/probe"), seq: z.number().int() }),
  z.strictObject({ type: z.literal("extension-host/dispose") }),
]);
export type MainToExtensionHostMessage = z.infer<typeof mainToExtensionHostMessageSchema>;

// -- Extension process -> Main --
export const extensionHostToMainMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("extension-host/ready"), gen: genSchema }),
  z.strictObject({ type: z.literal("extension-host/probe-ack"), seq: z.number().int() }),
  z.strictObject({
    type: z.literal("extension-host/log"),
    level: z.enum(["info", "warn", "error"]),
    message: z.string(),
    pluginId: z.string().optional(),
  }),
  // Planned restart: an active extension's manifest changed and Node cannot unload loaded modules. Not counted against crash budget.
  z.strictObject({ type: z.literal("extension-host/request-restart"), reason: z.string() }),
]);
export type ExtensionHostToMainMessage = z.infer<typeof extensionHostToMainMessageSchema>;

// -- Main -> Window Host --
export const mainToExtensionWindowMessageSchema = z.discriminatedUnion("type", [
  // Carries one MessagePortMain: L1 port connected directly to the extension process.
  z.strictObject({ type: z.literal("extension-host/pair"), gen: genSchema }),
  z.strictObject({ type: z.literal("extension-host/status"), status: extensionHostStatusSchema }),
  // Log console (§16.8): batch of entries appended in the same event loop turn; `getLogs` replies correlate by `requestId`.
  z.strictObject({
    type: z.literal("extension-host/logs"),
    entries: z.array(extensionLogEntrySchema).min(1),
  }),
  z.strictObject({
    type: z.literal("extension-host/logs-snapshot"),
    requestId: z.string().min(1),
    ...extensionLogsSnapshotSchema.shape,
  }),
]);
export type MainToExtensionWindowMessage = z.infer<typeof mainToExtensionWindowMessageSchema>;

// -- Window Host -> Main --
export const extensionWindowToMainMessageSchema = z.discriminatedUnion("type", [
  // Window Host services are ready for port pairing.
  z.strictObject({ type: z.literal("extension-host/window-ready") }),
  // Reload: Main resets crash budget and restarts. Bypasses extension process so it works even when hung or stopped.
  z.strictObject({ type: z.literal("extension-host/reload") }),
  // Log snapshot request (§16.8): Main replies immediately with `logs-snapshot`; Window Host keeps no copy.
  z.strictObject({
    type: z.literal("extension-host/logs-request"),
    requestId: z.string().min(1),
    ...getExtensionLogsInputSchema.shape,
  }),
]);
export type ExtensionWindowToMainMessage = z.infer<typeof extensionWindowToMainMessageSchema>;
