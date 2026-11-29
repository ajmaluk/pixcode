import type { Event } from "@pixcode/rpc";
import { ServiceChannels } from "@pixcode/shared";
import type {
  DecideExtensionActivationInput,
  DescribeExtensionEnableInput,
  ExtensionAuditEntry,
  ExtensionEnableImpact,
  ExtensionGrantsSnapshot,
  GetExtensionRecentActionsInput,
  GrantExtensionInput,
  RevokeExtensionInput,
  SetExtensionNotificationsInput,
} from "@pixcode/shared/extension-host";
import { createServiceDescriptor } from "#src/descriptors.js";

// Extension authorization facade (docs/plugins/extension-host.md §17.7, §17.8): grant, revocation, authorization status, activation confirmation and recent operations.
// The reason for splitting into separate channels: IExtensionsService already has 9 methods, and authorization is a set of independent intentions (9 methods: five for P3a, five for P3b
// decideActivation, P4's grants.request has two requests and receipts (§18.1 H12) and one notification switch (§18.1 H8)), and together they will exceed
// 12 public method limits for architectural access control; also allows "who can grant permissions" to be seen at a glance.
// It has the same owner as IExtensionsService (extensions-service of Window Host), and is only registered on the desktop native Host.
// It is not in the mobile phone remote control whitelist. The extension process does not have an entry that grants itself permissions: the extension-window channel only has call and subscribe.

/** The ability grants.request asks the Renderer to pop up the authorization dialog (§18.1 H12). */
export interface ExtensionGrantRequest {
  requestId: string;
  pluginId: string;
}

/** Renderer returns the receipt after the dialog box ends (the grant call also ends after confirmation). ok is false, indicating that the dialog box failed to pop up. */
export interface ExtensionGrantRequestAck {
  requestId: string;
  ok: boolean;
  error?: string;
}

export interface IExtensionGrantsService {
  /** Subscribe to the entire authorization status: receive the current one first (rev is 0 when the authorization record has not been read, and there is no plug-in), and then receive a new copy for each change. */
  onDynamicGrants(input?: undefined): Event<ExtensionGrantsSnapshot>;
  /** User confirms in authorization dialog. grants must be equal to the currently declared slot of the manifest, otherwise it is rejected (the request has expired). Write a line of audit. */
  grant(input: GrantExtensionInput): Promise<void>;
  /** Revoke all authorizations of the plug-in: delete the record, terminate its session call in progress, and write an audit line. */
  revoke(input: RevokeExtensionInput): Promise<void>;
  /** Called before enabling the plug-in: when another extension already holds the session permission and it has extension code, confirm and the holder are returned. */
  describeEnable(input: DescribeExtensionEnableInput): Promise<ExtensionEnableImpact>;
  /** "Recent operations" on the plug-in details page: the most recent audit lines of the plug-in, with the newest ones first. The audit file is read-only and contains no content. */
  getRecentActions(
    input: GetExtensionRecentActionsInput,
  ): Promise<{ entries: ExtensionAuditEntry[] }>;
  /**
   * "Confirmation required" decision (§17.7, P3b): For a plug-in that is waiting for activation after being installed from the plug-in store, allow it to be activated, otherwise it will be recorded as not activated.
   * The plugin does not reject while waiting.
   */
  decideActivation(input: DecideExtensionActivationInput): Promise<void>;
  /** "System Notification" switch on the details page (§18.1 H8, enabled by default): can only be changed when the notification level is in effect. Write a line of audit. */
  setNotificationsEnabled(input: SetExtensionNotificationsInput): Promise<void>;
  /** Capability grants.request (§18.1 H12): Extend the request host to open the authorization dialog. In-flight requests for the same plugin are merged into one. */
  onDynamicGrantRequests(input?: undefined): Event<ExtensionGrantRequest>;
  /** Receipt after the dialog box ends; Window Host then reads the authorization status as the return of grants.request. */
  ackGrantRequest(ack: ExtensionGrantRequestAck): Promise<void>;
}

export const IExtensionGrantsService = createServiceDescriptor<IExtensionGrantsService>(
  ServiceChannels.ExtensionGrants,
);
