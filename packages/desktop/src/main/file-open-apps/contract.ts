import type { FileApplicationInfo, FileApplicationTarget } from "@pixcode/shared";

/** The system-associated real identity does not cross IPC, it is only digested to the renderer. */
export interface NativeFileApplication {
  key: string;
  name: string;
  isDefault: boolean;
  iconPath?: string | null;
  /** Windows native resources have been attempted to be extracted; null indicates failure and does not fall back to the normal exe file icon. */
  iconDataUrl?: string | null;
  iconIndex?: number;
  iconLocationHresult?: number;
  /** Windows package identity, format handler identity and icon resource identity are retained separately. */
  appId?: string | null;
  progId?: string | null;
  iconIdentity?: string | null;
  suiteIconPath?: string | null;
  suiteIconDataUrl?: string | null;
  /** bundle/package/desktop identity; shared among installed copies of the same application, cannot be replaced by display name. */
  identity?: string;
  /** The version provided by the system is only used for deterministic selection of non-default copies of the same identity. */
  version?: string;
  /** When Linux lacks GIO, only items that can be confirmed to be opened through the system default launcher are retained. */
  launchKind?: "system-default";
}

export interface FileApplicationNativeAdapter {
  query(path: string, options?: { includeIcons?: boolean }): Promise<NativeFileApplication[]>;
  open(application: NativeFileApplication, path: string): Promise<void>;
}

export interface FileOpenAppsContract {
  /** No persistent state; except for local real files, an empty array will be returned if the system fails. */
  getFileApplications(target: FileApplicationTarget): Promise<FileApplicationInfo[]>;
  /**
   * The association is rechecked every time; the path/command provided by renderer will not be executed as applied.
   * The combination of files that will be executed is first confirmed by the user; the user cancels and returns `{ success: true, cancelled: true }`.
   */
  openFileWithApplication(
    applicationId: string,
    target: FileApplicationTarget,
  ): Promise<{ success: boolean; error?: string; cancelled?: boolean }>;
}
