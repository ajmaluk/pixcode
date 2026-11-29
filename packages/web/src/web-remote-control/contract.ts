import type { WebRemoteControlFailure, WebRemoteControlV2QrParams } from "@pixcode/shared";
import type { WebRemoteControlRelayV2Device } from "@pixcode/shared/web-remote-relay";
import type { WebOAuthProviderId } from "#src/auth/contract.js";
import type { WebAuthService } from "#src/auth/contract.js";

export interface WebRemoteControlDeviceGroup {
  deviceMid: string;
  name?: string;
  /** relay meta.platform (darwin / win32 / linux, etc.); falls back to locally remembered platform when offline. */
  platform?: string;
  onlineConnections: WebRemoteControlRelayV2Device[];
}

/** Locally seen online device display info; at least one of name / platform is non-empty. */
export interface KnownDevice {
  name?: string;
  platform?: string;
}

/** Read-only display profile for the device page account row; not an auth fact — login gating still relies on JWT. */
export interface WebRemoteControlDeviceListAccount {
  displayName: string;
  avatarUrl?: string;
  provider: WebOAuthProviderId;
}

export type WebRemoteControlDeviceListView = {
  kind: "devices";
  devices: WebRemoteControlDeviceGroup[];
  loading: boolean;
  error: boolean;
  account?: WebRemoteControlDeviceListAccount;
};

export type WebRemoteControlEntryView =
  | { kind: "callback" | "login" }
  | WebRemoteControlDeviceListView
  | { kind: "failure"; failure: WebRemoteControlFailure };

export interface WebRemoteControlEntryConnection {
  params: WebRemoteControlV2QrParams & { deviceSid: string };
  signal: AbortSignal;
  getToken(signal: AbortSignal): Promise<string>;
  onPaired(): void;
  onFailure(failure: WebRemoteControlFailure): void;
}

export interface WebRemoteControlEntryOptions {
  // Browser location/history/storage are injected via existing boundaries; do not store a separate auth fact.
  auth: Pick<
    WebAuthService,
    | "getPixCodeJwtToken"
    | "getSessionRevision"
    | "subscribeSessionChange"
    | "getActiveAccount"
    | "startLogin"
    | "logout"
  >;
  getHref(): string;
  replaceHref(href: string): void;
  storage: Pick<Storage, "getItem" | "setItem">;
  locale: "zh-CN" | "en-US";
  devices(jwt: string, signal: AbortSignal): Promise<WebRemoteControlRelayV2Device[]>;
  subscribeVisible(listener: () => void): () => void;
  loginOptions?: Parameters<WebAuthService["startLogin"]>[0];
  token(jwt: string, signal: AbortSignal): Promise<string>;
  connect(connection: WebRemoteControlEntryConnection): void;
  onView(view: WebRemoteControlEntryView): void;
}

export type * from "#src/web-remote-control/contracts/transport.js";
