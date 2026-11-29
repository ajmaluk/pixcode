const PIXCODE_JWT_INVALID_RESTART_MARKER_KEY = "pixcode:auth:jwt-invalid-restart";

interface RestartMarkerStorage {
  getItem(key: string): string | null;
  removeItem(key: string): void;
  setItem(key: string, value: string): void;
}

function resolveStorage(storage?: RestartMarkerStorage): RestartMarkerStorage | null {
  if (storage) {
    return storage;
  }
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function markPixCodeJwtInvalidRestart(storage?: RestartMarkerStorage): void {
  resolveStorage(storage)?.setItem(PIXCODE_JWT_INVALID_RESTART_MARKER_KEY, "1");
}

export function consumePixCodeJwtInvalidRestartMarker(storage?: RestartMarkerStorage): boolean {
  const resolved = resolveStorage(storage);
  if (!resolved || resolved.getItem(PIXCODE_JWT_INVALID_RESTART_MARKER_KEY) !== "1") {
    return false;
  }
  // This mark only serves this restart; if it is not deleted during reading, subsequent normal startups will still be forced back to the login page.
  resolved.removeItem(PIXCODE_JWT_INVALID_RESTART_MARKER_KEY);
  return true;
}
