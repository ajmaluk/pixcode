import type { WebRemoteControlRelayV2Device } from "@pixcode/shared/web-remote-relay";
import type { KnownDevice, WebRemoteControlDeviceGroup } from "#src/web-remote-control/contract.js";

/**
 * MID is only for device display; keep all online SIDs, while connection and business state remain isolated per SID.
 * knownDevices is the locally remembered MID -> device name/platform map: offline records have empty meta, so name and platform icon rely on it.
 */
export function groupWebRemoteControlDevices(
  records: WebRemoteControlRelayV2Device[],
  locale: string,
  knownDevices: ReadonlyMap<string, KnownDevice> = new Map(),
): WebRemoteControlDeviceGroup[] {
  const collator = new Intl.Collator(locale);
  // Prefer the record's own meta.name, falling back to the remembered name when missing; sorting and grouping share the same rule.
  const displayName = (record: WebRemoteControlRelayV2Device) =>
    record.meta.name?.trim() || knownDevices.get(record.device_mid)?.name || "";
  const displayPlatform = (record: WebRemoteControlRelayV2Device) =>
    record.meta.platform?.trim() || knownDevices.get(record.device_mid)?.platform || "";
  const sorted = records.toSorted((a, b) => {
    const aName = displayName(a);
    const bName = displayName(b);
    return (
      Number(b.online) - Number(a.online) ||
      Number(!aName) - Number(!bName) ||
      collator.compare(aName, bName) ||
      collator.compare(a.device_mid, b.device_mid) ||
      collator.compare(a.device_sid, b.device_sid)
    );
  });
  const groups = new Map<string, WebRemoteControlDeviceGroup>();
  for (const record of sorted) {
    let group = groups.get(record.device_mid);
    if (!group) {
      group = {
        deviceMid: record.device_mid,
        name: displayName(record) || undefined,
        onlineConnections: [],
      };
      groups.set(record.device_mid, group);
    }
    // Online records come first, so platform is taken from the first record that provides one; omit missing fields to preserve the existing projection shape.
    if (!group.platform) {
      const platform = displayPlatform(record);
      if (platform) group.platform = platform;
    }
    // Historical offline registrations no longer generate device rows; online SIDs must not be deduplicated into an arbitrary connection target.
    if (record.online) group.onlineConnections.push(record);
  }
  return [...groups.values()];
}
