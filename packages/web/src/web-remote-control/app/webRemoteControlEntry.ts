import type {
  WebRemoteControlDeviceListView,
  WebRemoteControlEntryConnection,
  WebRemoteControlEntryOptions,
  WebRemoteControlDeviceGroup,
} from "#src/web-remote-control/contract.js";
import type { WebRemoteControlRelayV2Device } from "@pixcode/shared/web-remote-relay";
import {
  parseWebRemoteControlExternalQrParams,
  type WebRemoteControlFailure,
} from "@pixcode/shared";
import { WebRemoteControlV2ConnectionError } from "@pixcode/shared/web-remote-relay";
import type { WebOAuthProviderId } from "#src/auth/contract.js";
import { groupWebRemoteControlDevices } from "#src/web-remote-control/domain/webRemoteControlDeviceGroups.js";
import {
  readKnownDevices,
  rememberKnownDevices,
} from "#src/web-remote-control/app/webRemoteControlKnownDevices.js";

export function isWebRemoteControlOAuthCallback(url: URL): boolean {
  const hashParams = new URLSearchParams(url.hash.startsWith("#") ? url.hash.slice(1) : url.hash);
  const hasParam = (name: string) => url.searchParams.has(name) || hashParams.has(name);
  const normalizedPath = url.pathname.replace(/\.html$/u, "").replace(/\/+$/u, "");
  return (
    ["/remote/v4", "/remote/v3", "/remote"].includes(normalizedPath) &&
    hasParam("state") &&
    (hasParam("access_token") || hasParam("error") || hasParam("error_description"))
  );
}

const LAST_DEVICE_KEY = "pixcode-web-remote-last-device-sid";
const LAST_DEVICE_MID_KEY = "pixcode-web-remote-last-device-mid";

/**
 * Automatic landing target for the most recent device: prefer the last SID if online; otherwise, if the same computer (last MID)
 * has exactly one online SID, connect to it. Desktop changes SID when re-registering and best-effort deletes the old SID,
 * so when last MID is missing we can only look it up from the old SID's offline record in the list.
 * When multiple online SIDs exist under the same MID, do not guess — let the user choose from the list.
 */
function resolveAutoConnectSid(
  records: readonly WebRemoteControlRelayV2Device[],
  groups: readonly WebRemoteControlDeviceGroup[],
  lastSid: string | null,
  lastMid: string | null,
): string | undefined {
  if (!lastSid && !lastMid) return undefined;
  const lastRecord = lastSid ? records.find((record) => record.device_sid === lastSid) : undefined;
  if (lastRecord?.online) return lastRecord.device_sid;
  const mid = lastMid || lastRecord?.device_mid;
  const connections = groups.find((group) => group.deviceMid === mid)?.onlineConnections ?? [];
  return connections.length === 1 ? connections[0]?.device_sid : undefined;
}

/** These two failure reasons indicate the current SID can no longer reach desktop and may continue by MID; other failures (including session-conflict) keep existing behavior. */
const LOST_TARGET_FAILURES: ReadonlySet<WebRemoteControlFailure["reason"]> = new Set([
  "device-not-owned",
  "desktop-disconnected",
]);

/** Handles only pre-connection admission; post-pairing workspace/recovery remains owned by existing bootstrap. */
export class WebRemoteControlEntry {
  private scope = new AbortController();
  private list:
    | {
        view: WebRemoteControlDeviceListView;
        unsubscribe: () => void;
        request?: Promise<void>;
        lastSid: string | null;
        lastMid: string | null;
        acceptedJwt?: string;
        acceptedRevision?: string | null;
      }
    | undefined;

  constructor(private readonly options: WebRemoteControlEntryOptions) {}

  dispose(): void {
    this.scope.abort();
    this.list?.unsubscribe();
    this.list = undefined;
  }

  private reset(): void {
    this.dispose();
    this.scope = new AbortController();
    const jwt = this.options.auth.getPixCodeJwtToken();
    const revision = this.options.auth.getSessionRevision();
    const unsubscribe = this.options.auth.subscribeSessionChange(() => {
      if (!this.matchesSession(jwt, revision)) void this.start();
    });
    this.scope.signal.addEventListener("abort", unsubscribe, { once: true });
  }

  private matchesSession(jwt: string | null, revision: string | null): boolean {
    return (
      this.options.auth.getPixCodeJwtToken() === jwt &&
      this.options.auth.getSessionRevision() === revision
    );
  }

  async start(): Promise<void> {
    this.reset();
    const url = new URL(this.options.getHref());
    if (isWebRemoteControlOAuthCallback(url)) {
      this.options.onView({ kind: "callback" });
      return;
    }
    if (!this.options.auth.getPixCodeJwtToken()) {
      this.options.onView({ kind: "login" });
      return;
    }
    const params = parseWebRemoteControlExternalQrParams(url.searchParams);
    if (!params) {
      this.options.onView({ kind: "failure", failure: { reason: "invalid-mobile-connection" } });
      return;
    }
    if (!params.deviceSid) {
      await this.openDevices(true);
      return;
    }
    this.connect({ ...params, deviceSid: params.deviceSid });
  }

  private async openDevices(autoConnect: boolean): Promise<void> {
    this.reset();
    let lastSid: string | null = null;
    let lastMid: string | null = null;
    try {
      if (autoConnect) {
        lastSid = this.options.storage.getItem(LAST_DEVICE_KEY);
        lastMid = this.options.storage.getItem(LAST_DEVICE_MID_KEY);
      }
    } catch {
      // Environments such as iOS private mode may disable storage; recent device is only a preference and must not block entry.
    }
    const account = this.options.auth.getActiveAccount() ?? undefined;
    this.list = {
      view: {
        kind: "devices",
        devices: [],
        loading: false,
        error: false,
        ...(account ? { account } : {}),
      },
      unsubscribe: this.options.subscribeVisible(() => {
        void this.refreshDevices();
      }),
      lastSid,
      lastMid,
    };
    await this.refreshDevices();
  }

  async refreshDevices(): Promise<void> {
    const list = this.list;
    if (!list) return;
    if (list.request) return list.request;
    const jwt = this.options.auth.getPixCodeJwtToken();
    const revision = this.options.auth.getSessionRevision();
    if (!jwt) return this.switchAccount();
    if (list.acceptedJwt && !this.matchesSession(list.acceptedJwt, list.acceptedRevision ?? null))
      return this.start();
    const { signal } = this.scope;
    list.view = { ...list.view, loading: true, error: false };
    this.options.onView(list.view);
    list.request = (async () => {
      try {
        const devices = await this.options.devices(jwt, signal);
        if (signal.aborted) return;
        // Responses after an account change must not provide devices or auto-connect basis for the new account.
        if (!this.matchesSession(jwt, revision)) return this.start();
        list.acceptedJwt = jwt;
        list.acceptedRevision = revision;
        // Read cache first to fill in names/platforms for offline records, then write back current online records; these are display preferences only and do not enter admission.
        const knownDevices = readKnownDevices(this.options.storage);
        const groups = groupWebRemoteControlDevices(devices, this.options.locale, knownDevices);
        rememberKnownDevices(this.options.storage, knownDevices, groups);
        list.view = { ...list.view, devices: groups, loading: false, error: false };
        const autoSid = resolveAutoConnectSid(devices, groups, list.lastSid, list.lastMid);
        // Auto-landing only consumes the first successful list; subsequent refreshes must not interrupt user selection.
        list.lastSid = null;
        list.lastMid = null;
        if (autoSid) this.selectDevice(autoSid);
        else this.options.onView(list.view);
      } catch (error) {
        if (signal.aborted) return;
        if (!this.matchesSession(jwt, revision)) return this.start();
        if (
          error instanceof WebRemoteControlV2ConnectionError &&
          error.reason === "auth-required"
        ) {
          await this.switchAccount();
          return;
        }
        list.view = { ...list.view, loading: false, error: true };
        this.options.onView(list.view);
      } finally {
        list.request = undefined;
      }
    })();
    return list.request;
  }

  selectDevice(sid: string): void {
    if (!this.list || this.list.view.loading || this.list.view.error) return;
    if (!this.matchesSession(this.list.acceptedJwt ?? null, this.list.acceptedRevision ?? null)) {
      void this.start();
      return;
    }
    const device = this.list.view.devices
      .flatMap((group) => group.onlineConnections)
      .find((item) => item.device_sid === sid);
    if (device) this.admit(device, true);
  }

  /** Shared admission for manual selection, recent device, and old-SID continuation: update URL and recent device, then use existing connect flow. */
  private admit(device: WebRemoteControlRelayV2Device, canResolveLostTarget: boolean): void {
    const url = new URL(this.options.getHref());
    url.searchParams.set("sid", device.device_sid);
    url.searchParams.set("mid", device.device_mid);
    const name = device.meta.name?.trim();
    if (name) url.searchParams.set("name", name);
    else url.searchParams.delete("name");
    this.options.replaceHref(url.href);
    this.rememberDevice(device.device_sid, device.device_mid);
    this.connect(
      {
        deviceSid: device.device_sid,
        deviceMid: device.device_mid,
        deviceName: name || undefined,
        appVersion: url.searchParams.get("app_version") || undefined,
      },
      canResolveLostTarget,
    );
  }

  /**
   * Bugfix: after desktop receives AUTH_FAILED, it re-registers and the same computer (MID) gets a new SID; old links or paired pages still hold the old SID,
   * and the old implementation only showed a failure screen requiring the user to manually click "Choose another device" or re-scan.
   * Reuse the auto-connect rule from the SID-less entry using the current account's device list once: continue only if there is exactly one other online SID under the same MID, otherwise show the original failure screen.
   */
  private async resolveLostTarget(
    params: WebRemoteControlEntryConnection["params"],
    failure: WebRemoteControlFailure,
  ): Promise<void> {
    this.reset();
    const { signal } = this.scope;
    const jwt = this.options.auth.getPixCodeJwtToken();
    const revision = this.options.auth.getSessionRevision();
    if (!jwt) return this.switchAccount();
    try {
      const devices = await this.options.devices(jwt, signal);
      if (signal.aborted) return;
      // Consistent with the device list: responses after an account change must not be used for continuation.
      if (!this.matchesSession(jwt, revision)) return this.start();
      const groups = groupWebRemoteControlDevices(
        devices,
        this.options.locale,
        readKnownDevices(this.options.storage),
      );
      const sid = resolveAutoConnectSid(
        devices,
        groups,
        params.deviceSid,
        params.deviceMid ?? null,
      );
      const device =
        sid && sid !== params.deviceSid
          ? groups
              .flatMap((group) => group.onlineConnections)
              .find((item) => item.device_sid === sid)
          : undefined;
      if (device) return this.admit(device, false);
    } catch (error) {
      if (signal.aborted) return;
      if (!this.matchesSession(jwt, revision)) return this.start();
      if (error instanceof WebRemoteControlV2ConnectionError && error.reason === "auth-required")
        return this.switchAccount();
    }
    this.options.onView({ kind: "failure", failure });
  }

  async chooseOtherDevice(): Promise<void> {
    this.reset();
    const url = new URL(this.options.getHref());
    for (const key of ["sid", "mid", "name", "hash", "t"]) url.searchParams.delete(key);
    this.options.replaceHref(url.href);
    await this.openDevices(false);
  }

  private rememberDevice(sid: string, mid: string | undefined): void {
    try {
      this.options.storage.setItem(LAST_DEVICE_KEY, sid);
      if (mid) this.options.storage.setItem(LAST_DEVICE_MID_KEY, mid);
    } catch {
      // Preference persistence failures do not affect connection or alter business state isolated by SID.
    }
  }

  private connect(
    params: WebRemoteControlEntryConnection["params"],
    canResolveLostTarget = true,
  ): void {
    this.reset();
    const { signal } = this.scope;
    // Connections formed via continuation cannot trigger continuation again before pairing to avoid looping between SIDs if the new target fails immediately; restored after pairing succeeds.
    let resolveLostTarget = canResolveLostTarget;
    this.options.connect({
      params,
      signal,
      getToken: async (tokenSignal) => {
        const jwt = this.options.auth.getPixCodeJwtToken();
        const revision = this.options.auth.getSessionRevision();
        if (!jwt) throw new WebRemoteControlV2ConnectionError("auth-required");
        try {
          const token = await this.options.token(jwt, tokenSignal);
          // Even a new revision of the same JWT must discard stale request results so the old session cannot keep pairing.
          if (!this.matchesSession(jwt, revision))
            throw new DOMException("Session changed", "AbortError");
          return token;
        } catch (error) {
          // Bugfix: 401 only invalidates the JWT used by this specific request. If another tab wrote a new JWT while this request was in flight,
          // the old implementation still logged out on 401, wiping the new login and returning to the login page. Treat as retryable so transport reads the new JWT on the next round.
          const current = this.options.auth.getPixCodeJwtToken();
          if (
            error instanceof WebRemoteControlV2ConnectionError &&
            error.reason === "auth-required" &&
            current &&
            !this.matchesSession(jwt, revision)
          )
            throw new WebRemoteControlV2ConnectionError("relay-unavailable", true);
          throw error;
        }
      },
      onPaired: () => {
        if (signal.aborted) return;
        resolveLostTarget = true;
        this.rememberDevice(params.deviceSid, params.deviceMid);
      },
      onFailure: (failure) => {
        if (signal.aborted) return;
        if (failure.reason === "auth-required") void this.switchAccount();
        else if (resolveLostTarget && LOST_TARGET_FAILURES.has(failure.reason))
          void this.resolveLostTarget(params, failure);
        else this.options.onView({ kind: "failure", failure });
      },
    });
  }

  startLogin(provider?: WebOAuthProviderId, signal?: AbortSignal): Promise<void> {
    return this.options.auth.startLogin({
      ...this.options.loginOptions,
      ...(provider ? { provider } : {}),
      appReturnTo: this.options.getHref(),
      signal,
    });
  }

  async switchAccount(): Promise<void> {
    this.reset();
    const { signal } = this.scope;
    await this.options.auth.logout();
    if (!signal.aborted) this.options.onView({ kind: "login" });
  }
}
