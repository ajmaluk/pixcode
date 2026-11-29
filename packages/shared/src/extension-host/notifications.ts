import { z } from "zod";
import { extensionLocalIdSchema } from "#src/extension-host/manifest.js";

// Capability `notifications.show` (docs/plugins/extension-host.md §18.1 H8): plugin asks host to show a system notification.
// Not showing is not an error: returns `shown: false` with reason. Host prepends plugin name to title; custom icons, sounds, buttons, or reply boxes are disallowed.

export const NOTIFICATION_TITLE_MAX_LENGTH = 64;
export const NOTIFICATION_BODY_MAX_LENGTH = 240;
/** Quota: 1 per plugin within 60s, 20 per local calendar day; counts only actually shown notifications. */
export const NOTIFICATION_MIN_INTERVAL_MS = 60_000;
export const NOTIFICATION_DAILY_LIMIT = 20;

export const notificationsShowInputSchema = z.strictObject({
  title: z.string().trim().min(1).max(NOTIFICATION_TITLE_MAX_LENGTH),
  body: z.string().trim().min(1).max(NOTIFICATION_BODY_MAX_LENGTH),
  /** View to open when clicked: local ID of a view declared in this plugin's manifest; focuses the window when omitted. */
  target: z.strictObject({ view: extensionLocalIdSchema }).optional(),
});
export type NotificationsShowInput = z.infer<typeof notificationsShowInputSchema>;

/**
 * Reasons for skipping display: `muted` (detail-page toggle off); `rate-limited` (quota exceeded); `disabled` (settings system notification toggle off);
 * `focused` (window is in foreground); `unsupported` (platform cannot show notifications: Web, mobile remote, OS unsupported).
 */
export const notificationSkipReasonSchema = z.enum([
  "muted",
  "rate-limited",
  "disabled",
  "focused",
  "unsupported",
]);
export type NotificationSkipReason = z.infer<typeof notificationSkipReasonSchema>;

export const notificationsShowResultSchema = z.strictObject({
  shown: z.boolean(),
  reason: notificationSkipReasonSchema.optional(),
});
export type NotificationsShowResult = z.infer<typeof notificationsShowResultSchema>;

/** Extension notification passed from Renderer via preload to Main (title already prefixed with plugin name). */
export const extensionNotificationPayloadSchema = z.strictObject({
  pluginId: z.string().min(1),
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(NOTIFICATION_BODY_MAX_LENGTH),
  /** Global ID of the view to open on click (`<pluginId>/<viewId>`). */
  viewId: z.string().min(1).optional(),
});
export type ExtensionNotificationPayload = z.infer<typeof extensionNotificationPayloadSchema>;

/** User clicked an extension notification: Main sends this back to the originating window. */
export const extensionNotificationClickSchema = z.strictObject({
  pluginId: z.string().min(1),
  viewId: z.string().min(1).optional(),
});
export type ExtensionNotificationClick = z.infer<typeof extensionNotificationClickSchema>;
