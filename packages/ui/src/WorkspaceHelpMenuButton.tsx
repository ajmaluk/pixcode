import { PreinstalledToolsDialog } from "@/preinstalled-tools/index.js";
import { useState } from "react";
import { DesktopCommandIds } from "@pixcode/shared";
import {
  TID_WORKSPACE_HELP_MENU_RESOURCE_MANAGER,
  TID_WORKSPACE_HELP_MENU_TRIGGER,
} from "@pixcode/shared/test-ids";
import {
  ActivityIcon,
  BookOpenIcon,
  CircleHelpIcon,
  CopyIcon,
  DownloadIcon,
  LightbulbIcon,
  InfoIcon,
  MessageSquareIcon,
  UsersIcon,
  RefreshCwIcon,
  ShieldAlertIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge.js";
import { Button } from "@/components/ui/button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.js";
import { cn } from "@/components/lib/utils.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { useFeedbackStore } from "@/feedback/feedbackStore.js";
import { useDesktopUpdateMenu } from "@/hooks/useDesktopUpdateMenu.js";
import { usePlatform } from "@/hooks/usePlatform.js";
import { useVulnerabilityReportUrl } from "@/hooks/useVulnerabilityReportUrl.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { createHelpMenuActionHandlers } from "@/lib/helpMenuActions.js";
import { toast } from "@/components/ui/toast.js";

export function WorkspaceHelpMenuButton({
  className,
  isDesktop = false,
}: {
  className?: string;
  /**
   * Whether it is desktop version. Injected by the mount instead of sniffing within the component: Web's IPlatformService stub also implements
   * executeDesktopCommand (no-op), it is judged that a "resource manager" that will not respond when clicked will appear on the web side.
   */
  isDesktop?: boolean;
}) {
  const { intl } = usePixCodeIntl();
  const platform = usePlatform();
  const [open, setOpen] = useState(false);
  const [preinstalledToolsOpen, setPreinstalledToolsOpen] = useState(false);
  const { url: vulnerabilityReportUrl, loading: vulnerabilityReportLoading } =
    useVulnerabilityReportUrl(open);
  const updateMenu = useDesktopUpdateMenu(isDesktop);
  const openFeedbackSubmit = useFeedbackStore((state) => state.openSubmit);
  const openFeatureRequest = useFeedbackStore((state) => state.openFeatureRequest);
  const helpMenuLabel = intl.formatMessage({ id: "workspaceHeader.help.menu" });
  const helpMenuActions = createHelpMenuActionHandlers({
    platform,
    intl,
    openSubmit: openFeedbackSubmit,
  });
  const handleOpenCommunity = () => {
    void platform.openCommunity();
  };
  const handleOpenResourceManager = () => {
    void platform.executeDesktopCommand(DesktopCommandIds.OpenResourceManager);
  };

  const handleShowAbout = () => {
    void platform.executeDesktopCommand(DesktopCommandIds.ShowAbout);
  };

  const handleCopyDeviceMid = async () => {
    try {
      const deviceMid = platform.getDeviceId();
      if (!deviceMid || typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        throw new Error("clipboard unavailable");
      }
      await navigator.clipboard.writeText(deviceMid);
      toast(intl.formatMessage({ id: "workspaceHeader.help.deviceMidCopied" }));
    } catch {
      toast(intl.formatMessage({ id: "workspaceHeader.help.deviceMidCopyFailed" }));
    }
  };

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <ControlHintTooltip title={helpMenuLabel} side="bottom">
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-md"
              // The Settings page will position the help button absolutely above the drag area at the top of Electron.
              // When only relying on the no-drag of the outer container, the real trigger may still be swallowed by the click in the drag area of ​​the title bar.
              className={cn(
                "text-foreground hover:bg-hover hover:text-foreground [app-region:no-drag]",
                className,
              )}
              aria-label={helpMenuLabel}
              data-testid={TID_WORKSPACE_HELP_MENU_TRIGGER}
            >
              <CircleHelpIcon className="size-4" />
            </Button>
          </DropdownMenuTrigger>
        </ControlHintTooltip>
        <DropdownMenuContent
          align="end"
          className="min-w-0 w-max [&_[data-slot=dropdown-menu-item]]:pr-6"
        >
          <DropdownMenuItem onSelect={helpMenuActions.openProductDocs}>
            <BookOpenIcon className="size-4" />
            {intl.formatMessage({ id: "workspaceHeader.help.docs" })}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={handleOpenCommunity}>
            <UsersIcon className="size-4" />
            {intl.formatMessage({ id: "workspaceHeader.help.community" })}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={helpMenuActions.openIssueReport}>
            <MessageSquareIcon className="size-4" />
            {intl.formatMessage({ id: "workspaceHeader.help.issueReport" })}
          </DropdownMenuItem>
          {vulnerabilityReportLoading || vulnerabilityReportUrl ? (
            <DropdownMenuItem
              disabled={vulnerabilityReportLoading}
              aria-busy={vulnerabilityReportLoading}
              onSelect={
                vulnerabilityReportUrl
                  ? () => platform.openExternal(vulnerabilityReportUrl)
                  : undefined
              }
            >
              <ShieldAlertIcon className="size-4" />
              {intl.formatMessage({ id: "workspaceHeader.help.reportVulnerability" })}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={openFeatureRequest}>
            <LightbulbIcon className="size-4" />
            {intl.formatMessage({ id: "workspaceHeader.help.productRequest" })}
          </DropdownMenuItem>
          {/* Windows/Linux does not have a native menu bar, and the self-drawn title bar arrow menu has also been offline.
            The resource manager can only be entered from here; the web side does not have this window and will not render. */}
          {isDesktop ? (
            <>
              <DropdownMenuSeparator />
              {/* The independent export entrance has been removed; the original menu actions are reused to keep packaging, system positioning and prompts consistent. */}
              <DropdownMenuItem onSelect={helpMenuActions.exportLogs}>
                <DownloadIcon className="size-4" />
                {intl.formatMessage({ id: "titleBar.menu.help.exportLogs" })}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={handleCopyDeviceMid}>
                <CopyIcon className="size-4" />
                {intl.formatMessage({ id: "workspaceHeader.help.copyDeviceMid" })}
              </DropdownMenuItem>
              <DropdownMenuItem
                data-testid={TID_WORKSPACE_HELP_MENU_RESOURCE_MANAGER}
                onSelect={handleOpenResourceManager}
              >
                <ActivityIcon className="size-4" />
                {intl.formatMessage({ id: "titleBar.menu.help.resourceManager" })}
              </DropdownMenuItem>
              <DropdownMenuItem
                data-testid="workspace-help-menu-preinstalled-tools"
                onSelect={() => setPreinstalledToolsOpen(true)}
              >
                <DownloadIcon className="size-4" />
                {intl.formatMessage({ id: "preinstalledTools.title" })}
              </DropdownMenuItem>
              {updateMenu.visible ? (
                <DropdownMenuItem
                  disabled={updateMenu.disabled}
                  onSelect={updateMenu.checkForUpdates}
                >
                  <RefreshCwIcon className="size-4" />
                  {updateMenu.labelId === "desktopMenu.help.restartToUpdate" ? (
                    <>
                      <span className="whitespace-nowrap">
                        {intl.formatMessage({ id: "desktopMenu.help.restartUpdateAction" })}
                      </span>
                      <Badge
                        variant="secondary"
                        className="h-4 px-1.5 py-0 bg-success/10 text-success"
                      >
                        {updateMenu.labelValues?.version}
                      </Badge>
                    </>
                  ) : (
                    intl.formatMessage({ id: updateMenu.labelId }, updateMenu.labelValues)
                  )}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onSelect={handleShowAbout}>
                <InfoIcon className="size-4" />
                {intl.formatMessage({ id: "titleBar.menu.help.about" })}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {isDesktop ? (
        <PreinstalledToolsDialog
          open={preinstalledToolsOpen}
          onOpenChange={setPreinstalledToolsOpen}
        />
      ) : null}
    </>
  );
}
