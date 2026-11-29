import type { WebRemoteControlDeviceGroup, KnownDevice } from "#src/web-remote-control/contract.js";

// Keep the legacy "device names" cache key so existing [mid, name] entries can be read directly.
export const KNOWN_DEVICES_KEY = "pixcode-web-remote-device-names";
/** Records are display preferences only; cap size to prevent unbounded localStorage growth, evicting the least recently updated entry. */
export const KNOWN_DEVICES_LIMIT = 50;

type KnownDeviceStorage = Pick<Storage, "getItem" | "setItem">;

function toKnownDevice(name: string, platform: string | undefined): KnownDevice | null {
  const trimmedName = name.trim();
  const trimmedPlatform = platform?.trim();
  if (!trimmedName && !trimmedPlatform) return null;
  return {
    ...(trimmedName ? { name: trimmedName } : {}),
    ...(trimmedPlatform ? { platform: trimmedPlatform } : {}),
  };
}

/**
 * Reads locally remembered MID -> device name/platform entries.
 * The relay only carries hostname and platform via auth_init.meta when online, so offline records have empty meta;
 * this cache is the sole source for offline device names and platforms. Read failures or corrupted data are treated as empty.
 */
export function readKnownDevices(storage: KnownDeviceStorage): Map<string, KnownDevice> {
  const devices = new Map<string, KnownDevice>();
  try {
    const raw = storage.getItem(KNOWN_DEVICES_KEY);
    if (!raw) return devices;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return devices;
    for (const item of parsed) {
      // Legacy format wrote [mid, name]; newer format writes [mid, name, platform] when platform is present.
      if (!Array.isArray(item) || (item.length !== 2 && item.length !== 3)) continue;
      const [mid, name, platform] = item as unknown[];
      if (typeof mid !== "string" || !mid || typeof name !== "string") continue;
      if (platform !== undefined && typeof platform !== "string") continue;
      const device = toKnownDevice(name, platform);
      if (device) devices.set(mid, device);
    }
  } catch {
    // Environments such as iOS private mode may disable storage, or legacy content may be invalid JSON; do not block list rendering.
    devices.clear();
  }
  return devices;
}

/**
 * Writes back devices from this refresh that have online connections and a name or platform.
 * Map insertion order tracks recency: delete then set moves an entry to the end, and eviction removes from the head.
 * Write failures are silently ignored since the caller already has the current projection.
 */
export function rememberKnownDevices(
  storage: KnownDeviceStorage,
  known: Map<string, KnownDevice>,
  groups: readonly WebRemoteControlDeviceGroup[],
): void {
  let touched = false;
  for (const group of groups) {
    if (group.onlineConnections.length === 0) continue;
    const device = toKnownDevice(group.name ?? "", group.platform);
    if (!device) continue;
    known.delete(group.deviceMid);
    known.set(group.deviceMid, device);
    touched = true;
  }
  if (!touched) return;
  while (known.size > KNOWN_DEVICES_LIMIT) {
    const oldest = known.keys().next().value;
    if (oldest === undefined) break;
    known.delete(oldest);
  }
  try {
    storage.setItem(
      KNOWN_DEVICES_KEY,
      JSON.stringify(
        [...known].map(([mid, device]) =>
          device.platform ? [mid, device.name ?? "", device.platform] : [mid, device.name ?? ""],
        ),
      ),
    );
  } catch {
    // Preference persistence failures do not affect this display or alter business state isolated by SID.
  }
}
