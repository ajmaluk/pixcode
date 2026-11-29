import type { Event } from "@pixcode/rpc";
import { ServiceChannels } from "@pixcode/shared";
import type {
  ContributionMessage,
  ExecuteCommandInput,
  ExtensionEnv,
  ExtensionHostStatus,
  ExtensionLogEntry,
  ExtensionLogsSnapshot,
  ExtensionStaticTable,
  GetExtensionLogsInput,
  MentionItemsResult,
  ProvideMentionItemsInput,
  WorkbenchReport,
} from "@pixcode/shared/extension-host";
import { createServiceDescriptor } from "#src/descriptors.js";

/**
 * The slot data message (§16.1) received by Renderer has two owners' data in one stream:
 * - `static`: static table (owner is this service), the whole copy; push a new copy after rereading the list.
 * - `snapshot` / `delta`: contribution table (owner is the extension process: running status and dynamic values).
 * - `detached`: There are currently no connected extension processes (restarting or stopped). It is not a second contribution table, it just means "no snapshot available";
 *   Static tables are not affected.
 */
export type ExtensionsContributionsMessage =
  | ContributionMessage
  | { kind: "detached" }
  | { kind: "static"; table: ExtensionStaticTable };

/**
 * Window Host's extension facade (docs/plugins/extension-host.md §3.5, §4). Renderer only works with
 * IExtensionViewsService (Extension Views, views/contract.ts) access extensions.
 * Only register on the desktop local Host: do not enter the remote workspace RPC contract, source-settings and mobile phone whitelist.
 */
export interface IExtensionsService {
  /**
   * Subscription slot data: first collect the current static table (the rev is 0 and there are no plug-ins when the list has not been read), and then collect the snapshot of the current contribution table
   * (Collect detached if not available), followed by the reread static table, increments and subsequent snapshots. Static table in plugin manifest changes with
   * Reread when "reloading extension"; static table remains as usual when extension process is stopped.
   */
  onDynamicContributions(input?: undefined): Event<ExtensionsContributionsMessage>;
  /** Subscribe to extended process status (owner is the supervisor of Main): receive the current status first, and then receive changes. */
  onDynamicHostStatus(input?: undefined): Event<ExtensionHostStatus>;
  /** Execute extension commands (e.g. click on the composer.status entry). Scope is verified by Window Host. */
  executeCommand(input: ExecuteCommandInput): Promise<void>;
  /**
   * Candidates for composer.mention (§16.6): command item calls extended commands, tool item calls CLI plugins/mentionItems
   * (If you want a session, use the warm-up session for drafting). No design cancellation: seq is brought back as it is, and Renderer only uses the latest one. Errors are converted into codes in the result.
   */
  provideMentionItems(input: ProvideMentionItemsInput): Promise<MentionItemsResult>;
  /** Reload extension: ask Main via parentPort to zero out the crash budget and restart the extension process, and reread the static table. */
  reload(): Promise<void>;
  /**
   * Session on report screen (③ Renderer report): The entire report when the selected model changes in pane, draft, focus or draft.
   * Window Host only holds the most recent copy.
   */
  reportWorkbench(report: WorkbenchReport): Promise<void>;
  /** Report App environment (③ Renderer report, §16.11): called when the language changes. Window Host only holds the most recent copy. */
  reportEnv(env: ExtensionEnv): Promise<void>;
  /**
   * Log snapshot (§16.8): The owner of the buffer is the supervisor of Main. This service forwards the request to Main as it is without leaving a copy.
   * When sinceSeq is used, only the entries after it are included (the Renderer will complete it when it finds that seq is not continuous).
   */
  getLogs(input: GetExtensionLogsInput): Promise<ExtensionLogsSnapshot>;
  /** Subscribe to additional logs: Main event loops one batch per round, and this service only forwards them. No replay when subscribing, subscribe first and then getLogs. */
  onDynamicLogs(input?: undefined): Event<ExtensionLogEntry[]>;
}

export const IExtensionsService = createServiceDescriptor<IExtensionsService>(
  ServiceChannels.Extensions,
);
