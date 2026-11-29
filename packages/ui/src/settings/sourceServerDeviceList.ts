/** "Recently used" sorting input for device lists (RDUX-13). */
export interface SourceServerDeviceRecency {
  sourceServerId: string;
  online: boolean;
  /** Newer time in recently online vs. recently opened projects; unknown is 0. */
  lastUsedAt: number;
}

/** Online devices come first, and the rest are in descending order of recent use; the snapshot order is maintained at the same time. */
export function rankSourceServerDevicesByRecentUse(
  devices: readonly SourceServerDeviceRecency[],
): string[] {
  return devices
    .map((device, index) => ({ device, index }))
    .sort(
      (left, right) =>
        Number(right.device.online) - Number(left.device.online) ||
        right.device.lastUsedAt - left.device.lastUsedAt ||
        left.index - right.index,
    )
    .map(({ device }) => device.sourceServerId);
}

/**
 * Freeze sorting: Sort once when it is ready for the first time; after that, the position will not move when the status changes, and the newly appeared devices in the snapshot will be inserted at the top.
 * Removed devices are deleted directly. If there is no change, the original array reference is returned, which can be used to derive the state during the rendering period to determine whether it needs to be updated.
 */
export function reconcileSourceServerDeviceOrder(
  previous: readonly string[] | null,
  devices: readonly SourceServerDeviceRecency[],
): readonly string[] {
  if (!previous) return rankSourceServerDevicesByRecentUse(devices);
  const known = new Set(previous);
  const present = new Set(devices.map((device) => device.sourceServerId));
  const added = devices
    .map((device) => device.sourceServerId)
    .filter((sourceServerId) => !known.has(sourceServerId));
  const kept = previous.filter((sourceServerId) => present.has(sourceServerId));
  if (added.length === 0 && kept.length === previous.length) return previous;
  return [...added, ...kept];
}

/** After removing the leading and trailing blanks from the search term, it will match any field in a case-insensitive manner; an empty search term will match all. */
export function matchesSourceServerDeviceSearch(
  query: string,
  fields: readonly (string | undefined)[],
): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  return fields.some((field) => field?.toLocaleLowerCase().includes(needle));
}
