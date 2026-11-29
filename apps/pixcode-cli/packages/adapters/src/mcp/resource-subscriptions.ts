/**
 * MCP resource subscription registration form (pure memory, no IO).
 * Key = (serverName, uri) → subscriberKey registration; only subscribe to the server once when the same connection is shared by multiple sessions.
 * Successful registrations are counted separately from pending applications called for each time. Cancellation cannot delete previously successful or other registrations called in progress.
 * The actual requests to the server, reconnection replay and logs are all in the adapter; here only counting and snapshots are taken care of.
 */
interface SubscriptionRegistration {
  committed: boolean;
  pending: number;
}

export class McpResourceSubscriptionRegistry {
  private readonly byServer = new Map<string, Map<string, Map<string, SubscriptionRegistration>>>();

  /** Register this application before waiting for connection; completing the callback can only settle itself, and registrations that have been explicitly deleted cannot be revived. */
  begin(
    serverName: string,
    uri: string,
    subscriberKey: string,
  ): {
    commit: () => void;
    release: () => boolean;
  } {
    const byUri =
      this.byServer.get(serverName) ?? new Map<string, Map<string, SubscriptionRegistration>>();
    this.byServer.set(serverName, byUri);
    const subscribers = byUri.get(uri) ?? new Map<string, SubscriptionRegistration>();
    const entry = subscribers.get(subscriberKey) ?? { committed: false, pending: 0 };
    entry.pending++;
    subscribers.set(subscriberKey, entry);
    byUri.set(uri, subscribers);
    let settled = false;
    const finish = (committed: boolean): boolean => {
      if (settled) return false;
      settled = true;
      if (subscribers.get(subscriberKey) !== entry) return false;
      entry.pending--;
      entry.committed ||= committed;
      if (entry.committed || entry.pending > 0) return false;
      return this.remove(serverName, uri, subscriberKey)?.last ?? false;
    };
    return {
      commit: () => {
        finish(true);
      },
      release: () => finish(false),
    };
  }

  /** Undo a subscriber; returns null if not registered, otherwise returns whether it is the last one (the uri has been removed from the table at this time). */
  remove(serverName: string, uri: string, subscriberKey: string): { last: boolean } | null {
    const byUri = this.byServer.get(serverName);
    const subscribers = byUri?.get(uri);
    if (!byUri || !subscribers || !subscribers.delete(subscriberKey)) return null;
    if (subscribers.size > 0) return { last: false };
    byUri.delete(uri);
    return { last: true };
  }

  /** Clean up by subscriberKey prefix (session is closed); return the (server, uri) that is therefore reset to zero and needs to be unsubscribed from the server. */
  removeByPrefix(subscriberKeyPrefix: string): Array<{ serverName: string; uri: string }> {
    const released: Array<{ serverName: string; uri: string }> = [];
    for (const [serverName, byUri] of this.byServer) {
      for (const [uri, subscribers] of byUri) {
        for (const key of subscribers.keys()) {
          if (key.startsWith(subscriberKeyPrefix)) subscribers.delete(key);
        }
        if (subscribers.size === 0) {
          byUri.delete(uri);
          released.push({ serverName, uri });
        }
      }
    }
    return released;
  }

  /** Subscriber to a uri (attached when notifying resources/updated). */
  subscribers(serverName: string, uri: string): string[] {
    return [...(this.byServer.get(serverName)?.get(uri)?.keys() ?? [])];
  }

  /** Deduplication of all subscribers of a certain server (attached when notifying resources/list_changed). */
  allSubscribers(serverName: string): string[] {
    const out = new Set<string>();
    for (const keys of this.byServer.get(serverName)?.values() ?? []) {
      for (const key of keys.keys()) out.add(key);
    }
    return [...out];
  }

  /** URI registered by a certain server (replayed after reconnection). */
  uris(serverName: string): string[] {
    return [...(this.byServer.get(serverName)?.keys() ?? [])];
  }

  /** Snapshot (test/diagnostics): serverName → uri → number of subscribers. */
  counts(): Record<string, Record<string, number>> {
    const out: Record<string, Record<string, number>> = {};
    for (const [serverName, byUri] of this.byServer) {
      out[serverName] = Object.fromEntries(
        [...byUri].map(([uri, subscribers]) => [uri, subscribers.size]),
      );
    }
    return out;
  }
}
