# Header Workspace and Branch Hints

Workspace Header no longer displays the capsules and branch switch entrances in the working area after the name of the mission. The ghost icon button before the domain information is entered: Show Folder locally, Cloud/Wide.

Title area element spacing is `gap-2`(8px); Cell phone narrow screen continues to be used. `gap-1` Tight space. Header Default Internal Left Margin is 8px()`p-2`) consistent with the inner margins of the base right; When the sidebar closes, the window control button space is kept on the platform.

## Behaviour

- Tasks already exist to show icon entry, and new task drafts continue to hide the context of the workspace.
- Hover, keyboard focus or dot to show working area names, existing remote host identifiers and branches down on time; Non-Git Workspace omitted branch, Detached HEAD Re-enacting the existing localized text.
- Clipboard floats, fixed `w-72`(288px),`rounded-xl`,`bg-popover`,`shadow-md`, the inner margin is 12 px, the line spacing is 12 px. Press the " Workspace Icon + Name " " Branch Icon + Branch" to the left of the rows and use `text-ui-base`; long text breaks, and the icon does not shrink. No additional task count, path or operation item.
- The remote control also displays a compact icon, which can be viewed by point, without relying on the over.
- Harmonize text and icons of the workspace with the two rows of the branch `text-popover-foreground`, the branch does not reduce transparency.
- Header no longer provides branch switching; Chat input and other locations `GitBranchSwitcher` Keeps the original list, creates and does not submit changes to save process.

## Data sources

- Hint Read Existing Directly `gitSummary`, branch name reused `resolveGitBranchTriggerLabel`. Do not add Git service call.
- Local/Darly Identification, workspaceIdentity and remoteSessionId Continue the existing boundary without changing the connection or mission status.
