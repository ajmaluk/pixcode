export interface EnsureSourceServerBoundaryAcknowledgedOptions<TVersion extends number> {
  currentVersion?: TVersion;
  targetVersion: TVersion;
  requestAcknowledgement: () => Promise<boolean>;
  persistVersion: (version: TVersion) => Promise<void>;
  isCurrent?: () => boolean;
}

/**
 * The first phase capability boundary is required acknowledgement: the version will be persisted only after explicit confirmation by the user.
 * Cancellation, concurrent acknowledgment conflicts, or component unloading cannot pretend to have been read.
 */
export async function ensureSourceServerBoundaryAcknowledged<TVersion extends number>(
  options: EnsureSourceServerBoundaryAcknowledgedOptions<TVersion>,
): Promise<boolean> {
  if (options.isCurrent?.() === false || options.currentVersion === options.targetVersion)
    return false;
  if (!(await options.requestAcknowledgement())) return false;
  // After connection/form cancellation, late confirmation cannot replace the first introduction of expired intent consumption.
  if (options.isCurrent?.() === false) return false;
  await options.persistVersion(options.targetVersion);
  return true;
}
