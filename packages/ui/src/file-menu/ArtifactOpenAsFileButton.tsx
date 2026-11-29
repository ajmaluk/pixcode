import { useCallback, useEffect, useRef, useState } from "react";
import type { FileApplicationInfo, IPlatformService } from "@pixcode/shared";
import { ChevronDownIcon, CopyIcon, DownloadIcon, FolderOpenIcon } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.js";
import { toast } from "@/components/ui/toast.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { fileSaveSuccessMessageId, MAX_FILE_COPY_BYTES } from "@/file-menu/fileCopy.js";
import { logger } from "@/logger.js";
import { DefaultFileApplicationLabel } from "@/file-menu/DefaultFileApplicationLabel.js";
import { FileApplicationChoices } from "@/file-menu/FileApplicationChoices.js";

/**
 * The "Open as file" segment button in the product tab header (docs/dynamic-workflow/authoring.md "How the user sees them").
 *
 * ⚠ Terminology: artifact = the output of a script published to the user via `artifact.*`, not the engine's `RunSettlement.artifact`.
 *
 * The file is a local copy (`materializeWorkflowArtifactFile`) written by the host by tab **the version of bytes that has been read**,
 * Not a file in the CLI artifact store - see desktop's `workflowArtifactFile.ts` for the reason. Main button system
 * The default app opens; chevron lists the system-associated apps in the current copy format and can save the current version.
 * Followed by location actions: "Display in workspace" (when the product has a workspace source that is reachable by the local machine) and "Copy absolute path".
 * "Display in workspace" is included here to leave only one file control in the header; when the mobile Web cannot open the native App
 * Only a button to save the current version is provided.
 */
interface ArtifactOpenAsFileButtonProps {
  runId: string;
  artifactId: string;
  version: number;
  /** The file name of the copy (including extension, the extension determines which app the system uses to open it). */
  fileName: string;
  /** **The bytes of this version**; if it has not been read (or the read belongs to another version), null is passed and the button is disabled. */
  bytes: Uint8Array | null;
  /** "Show in workspace": The file tree with bound paths is revealed; if it is absent, it means there is no such item in the menu. */
  onReveal?: () => void;
}

type MaterializeCapablePlatform = IPlatformService &
  Required<Pick<IPlatformService, "materializeWorkflowArtifactFile" | "openExternalFile">>;

function canOpenAsFile(platform: IPlatformService | null): platform is MaterializeCapablePlatform {
  return (
    platform !== null &&
    platform.materializeWorkflowArtifactFile !== undefined &&
    platform.openExternalFile !== undefined
  );
}

/** Whether the current host can provide a local open menu including "Show in workspace". */
export function useCanOpenArtifactAsFile(): boolean {
  return canOpenAsFile(useOptionalPlatform());
}

/** The ability to save does not mean that the open menu can be displayed; the Web still needs to retain the workspace positioning entrance independently. */
export function useCanSaveArtifactAsFile(): boolean {
  const platform = useOptionalPlatform();
  return canOpenAsFile(platform) || Boolean(platform?.saveFile);
}

export function ArtifactOpenAsFileButton(props: ArtifactOpenAsFileButtonProps) {
  const platform = useOptionalPlatform();
  if (!canOpenAsFile(platform))
    return platform?.saveFile ? <ArtifactSaveButton {...props} platform={platform} /> : null;
  return <OpenAsFileSplitButton {...props} platform={platform} />;
}

function OpenAsFileSplitButton({
  runId,
  artifactId,
  version,
  fileName,
  bytes,
  onReveal,
  platform,
}: ArtifactOpenAsFileButtonProps & { platform: MaterializeCapablePlatform }) {
  const { intl } = usePixCodeIntl();
  const key = `${runId}\u0000${artifactId}\u0000${version}\u0000${fileName}`;
  const currentKey = useRef(key);
  currentKey.current = key;
  const [applicationQuery, setApplicationQuery] = useState<{
    key: string;
    apps: FileApplicationInfo[] | null;
  } | null>(null);
  const editors = applicationQuery?.key === key ? applicationQuery.apps : null;
  const defaultApplication = editors?.find((app) => app.isDefault) ?? null;
  const query = useRef(0);
  useEffect(() => {
    setApplicationQuery(null);
    query.current += 1;
    return () => {
      query.current += 1;
    };
  }, [runId, artifactId, version, fileName]);

  // One version, one copy path: Opening the same version no longer retransmits up to 20 MiB bytes through IPC. What is stored is a promise,
  // Even if you click twice, it will only click once; if it fails, it will be cached and try again next time.
  const pathsRef = useRef(new Map<string, Promise<string>>());
  const ensureLocalPath = useCallback((): Promise<string> => {
    const key = `${runId}\u0000${artifactId}\u0000${version}\u0000${fileName}`;
    const cached = pathsRef.current.get(key);
    if (cached !== undefined) return cached;
    if (bytes === null) return Promise.reject(new Error("artifact bytes are not loaded"));
    const pending = platform
      .materializeWorkflowArtifactFile({ runId, artifactId, version, fileName, bytes })
      .then((result) => result.localPath);
    pathsRef.current.set(key, pending);
    pending.catch(() => pathsRef.current.delete(key));
    return pending;
  }, [artifactId, bytes, fileName, platform, runId, version]);

  const reportFailure = useCallback(
    (action: string, error: unknown) => {
      logger.warn("[workflow-artifacts] Failed to open as file", {
        action,
        artifactId,
        error: error instanceof Error ? error.message : String(error),
        runId,
        version,
      });
      toast(intl.formatMessage({ id: "chat.toolCall.workflow.run.artifacts.openAsFileFailed" }));
    },
    [artifactId, intl, runId, version],
  );

  const openWith = useCallback(
    (
      action: string,
      open: (localPath: string) => Promise<{ success: boolean; error?: string }>,
    ) => {
      void ensureLocalPath()
        .then(open)
        .then((result) => {
          if (!result.success) reportFailure(action, result.error ?? "unknown-error");
        })
        .catch((error: unknown) => reportFailure(action, error));
    },
    [ensureLocalPath, reportFailure],
  );

  const handleOpenDefault = () =>
    openWith("default-app", (localPath) =>
      defaultApplication && platform.openFileWithApplication
        ? platform.openFileWithApplication(defaultApplication.id, {
            path: localPath,
            pathKind: "file",
          })
        : platform.openExternalFile(localPath),
    );

  const handleOpenInEditor = (editor: FileApplicationInfo) => {
    // The copy is always on the host machine: the remote workspace does not have remoteTarget, otherwise it will be opened as a remote path.
    openWith(`editor:${editor.id}`, (localPath) =>
      platform.openFileWithApplication!(editor.id, { path: localPath, pathKind: "file" }),
    );
  };

  const handleCopyPath = () => {
    void ensureLocalPath()
      .then((localPath) => navigator.clipboard?.writeText(localPath))
      .catch((error: unknown) => reportFailure("copy-path", error));
  };

  const loadEditors = useCallback(() => {
    const request = ++query.current;
    setApplicationQuery({ key, apps: null });
    void ensureLocalPath()
      .then((path) => platform.getFileApplications?.({ path, pathKind: "file" }) ?? [])
      .then((apps) => {
        if (request === query.current && currentKey.current === key)
          setApplicationQuery({ key, apps });
      })
      .catch((error: unknown) => {
        if (request !== query.current || currentKey.current !== key) return;
        logger.warn("[workflow-artifacts] Failed to obtain the opening method", {
          error: String(error),
        });
        setApplicationQuery({ key, apps: [] });
      });
  }, [ensureLocalPath, key, platform]);
  // Querying related applications requires materializing the version copy first, which can only be triggered by user operations such as opening a menu;
  // Mounting, loading bytes, or switching versions cannot write products to the local machine in order to prefetch icons.

  const disabled = bytes === null;
  const label = intl.formatMessage({ id: "chat.toolCall.workflow.run.artifacts.openAsFile" });
  const chooseLabel = intl.formatMessage({ id: "appHeader.selectOpenApp" });

  return (
    <DropdownMenu onOpenChange={(open) => open && loadEditors()}>
      {/* Segmented shell: main action on the left, menu on the right (DESIGN.md "Composite triggers"). Highly align the head's sm button. */}
      <div className="flex h-6 shrink-0 items-center overflow-hidden rounded-md border border-border bg-input transition-colors hover:border-border-hover">
        <Button
          className="h-6 rounded-none border-0 pr-1.5"
          data-testid="workflow-artifact-open-as-file"
          disabled={disabled}
          title={intl.formatMessage(
            {
              id: defaultApplication
                ? "fileActions.openInApplication"
                : "chat.previewCards.openDefaultApp",
            },
            defaultApplication ? { application: defaultApplication.name } : undefined,
          )}
          aria-label={intl.formatMessage(
            {
              id: defaultApplication
                ? "fileActions.openInApplication"
                : "chat.previewCards.openDefaultApp",
            },
            defaultApplication ? { application: defaultApplication.name } : undefined,
          )}
          onClick={handleOpenDefault}
          size="sm"
          type="button"
          variant="ghost"
        >
          <DefaultFileApplicationLabel application={defaultApplication}>
            {label}
          </DefaultFileApplicationLabel>
        </Button>
        <DropdownMenuTrigger asChild>
          <Button
            aria-label={chooseLabel}
            className="!w-5 rounded-none border-0 text-foreground-subtlest"
            data-testid="workflow-artifact-open-as-file-menu"
            disabled={disabled}
            size="icon-sm"
            title={chooseLabel}
            type="button"
            variant="ghost"
          >
            <ChevronDownIcon aria-hidden="true" className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
      </div>
      <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-1rem)]">
        <FileApplicationChoices
          applications={editors ?? []}
          loading={editors === null}
          onOpenDefault={handleOpenDefault}
          onSelect={handleOpenInEditor}
        />
        <DropdownMenuSeparator />
        {platform.saveFile && (
          <ArtifactSaveButton
            runId={runId}
            artifactId={artifactId}
            version={version}
            fileName={fileName}
            bytes={bytes}
            platform={platform}
            menu
          />
        )}
        <DropdownMenuSeparator />
        {onReveal === undefined ? null : (
          // What is displayed is the original in the workspace, no copy (the same path as the original button in the tab head).
          <DropdownMenuItem data-testid="workflow-artifact-open-as-file-reveal" onSelect={onReveal}>
            <FolderOpenIcon aria-hidden="true" className="size-4" />
            {intl.formatMessage({ id: "chat.toolCall.workflow.run.artifacts.reveal" })}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={handleCopyPath}>
          <CopyIcon aria-hidden="true" className="size-4" />
          {intl.formatMessage({ id: "fileActions.copyAbsolutePath" })}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ArtifactSaveButton({
  bytes,
  fileName,
  platform,
  menu = false,
}: ArtifactOpenAsFileButtonProps & { platform: IPlatformService; menu?: boolean }) {
  const { intl } = usePixCodeIntl();
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!bytes || !platform.saveFile || pending.current) return;
    pending.current = true;
    setSaving(true);
    try {
      if (bytes.byteLength > MAX_FILE_COPY_BYTES) throw new Error("file_too_large");
      // What is copied is the original bytes of the version that the caller has checked, and the latest version of the workspace is not read back.
      const result = await platform.saveFile({
        data: Uint8Array.from(bytes).buffer,
        suggestedName: fileName,
      });
      if (!result.success && !result.canceled) throw new Error(result.error || "save_failed");
      const messageId = fileSaveSuccessMessageId(result, platform.canOpenLocalFiles);
      if (messageId) toast(intl.formatMessage({ id: messageId }));
    } catch (error) {
      logger.warn("[workflow-artifacts] Failed to save copy of artifacts", {
        error: String(error),
      });
      toast(
        intl.formatMessage({
          id:
            error instanceof Error && error.message === "file_too_large"
              ? "fileActions.saveAsTooLarge"
              : "fileActions.saveAsFailed",
        }),
      );
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };
  const content = (
    <>
      <DownloadIcon className="size-4" />
      {intl.formatMessage({ id: "fileActions.saveAs" })}
    </>
  );
  return menu ? (
    <DropdownMenuItem disabled={bytes === null || saving} onSelect={() => void save()}>
      {content}
    </DropdownMenuItem>
  ) : (
    <Button
      variant="ghost"
      size="sm"
      disabled={bytes === null || saving}
      onClick={() => void save()}
      data-testid="workflow-artifact-save-as"
    >
      {content}
    </Button>
  );
}
