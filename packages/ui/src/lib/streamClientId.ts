/**
 * Device identifier - renderer in-process singleton cache
 *
 * Generate strategy:
 * - Desktop: Use the deviceMid provided by the main process (SHA-256 based on the userData path, stable and unique)
 * - Mobile phone (Web remote control): use physical attribute fingerprint (browserPlatform + screen.width/height + colorDepth),
 *   Resistant to browser/network/language/time zone changes, changes will only occur when changing mobile phones
 */
import { createUuid } from "@pixcode/shared";

let cachedStreamClientId: string | null = null;

/**
 * Get a stable device ID.
 *
 * Desktop: deviceMid (in-process singleton)
 * Mobile terminal: Physical attribute fingerprint (browserPlatform | screen.width | screen.height | colorDepth)
 */
export function getStreamClientId(): string {
  if (cachedStreamClientId) {
    return cachedStreamClientId;
  }
  // Bugfix: Previously, each hook instance generated its own streamClientId, and the same device was under different pages/instances.
  // It is possible to use a different clientId to send a message, and it will be misjudged as "another device" when switching back to the task.
  // This is changed to a singleton in the renderer process to ensure that all tasks of this device share the same clientId.
  // For mobile phones, physical attribute fingerprints are used instead of random UUIDs, which remain stable even when changing browsers/networks/languages/time zones.
  cachedStreamClientId = `renderer:${createUuid()}`;
  return cachedStreamClientId;
}

/**
 * Set the stable device ID (provided by platform.getDeviceId()).
 * Must be called before the first call to getStreamClientId().
 */
export function setStreamClientId(deviceId: string): void {
  const normalizedDeviceId = deviceId.trim();
  if (!normalizedDeviceId) {
    // If deviceId writes an empty string when injecting an exception, all instances will share "renderer:".
    // owner/observer filtering will misjudge the same client. This falls back to a stable random value within the process to avoid cross-instance collisions.
    cachedStreamClientId = cachedStreamClientId ?? `renderer:fallback-${createUuid()}`;
    return;
  }
  cachedStreamClientId = `renderer:${normalizedDeviceId}`;
}

/**
 * Generate physical attribute fingerprints on the mobile phone.
 * Used by the mobile phone to generate a stable device ID before platform.getDeviceId() returns.
 */
export function generateMobileDeviceFingerprint(): string {
  const nav = globalThis.navigator as Navigator & { platform?: string };
  const platform = nav?.platform ?? "";
  const screenWidth = globalThis.screen?.width;
  const screenHeight = globalThis.screen?.height;
  const colorDepth = globalThis.screen?.colorDepth;
  const parts = [
    platform,
    screenWidth !== undefined ? String(screenWidth) : "",
    screenHeight !== undefined ? String(screenHeight) : "",
    colorDepth !== undefined ? String(colorDepth) : "",
  ];
  return parts.filter(Boolean).join("|");
}
