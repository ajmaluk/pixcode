// New source files were originally scattered in the legacy root, preventing CI from confirming ownership; public entry points are consolidated into the managed module.
export * from "#src/web-remote-relay/contract.js";
export * from "#src/web-remote-relay/domain/retry.js";
export * from "#src/web-remote-relay/domain/heartbeatTiming.js";
export * from "#src/web-remote-relay/domain/webRemoteControlActions.js";
// Packet schemas and limits for the mobile log channel (mobile-log / mobile-log-pull).
export * from "#src/web-remote-relay/mobileLog.js";
export { WebRemoteControlV2Heartbeat } from "#src/web-remote-relay/adapters/heartbeat.js";

export {
  collectMobilePushEvents,
  type MobilePushObservation,
} from "#src/web-remote-relay/domain/notification.js";
