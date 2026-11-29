# Setup page " Personalization " (user-defined command)

## Background

User-defined command (Personalization) capability: Users write a global directive, and they are not allowed to use it. Agent Compliance with all sessions. Drop in Settings Pages Agent The first "personalization" of the Capability cluster.

There is only one layer of interaction: click on the sidebar " Personalize " to enter the editor without going through the list entry to jump on the secondary edit page.

## Single source of facts: `~/.pixcode/AGENTS.md`

The editor reads and writes the file. CLI Existing user-level default command file `{home}/.pixcode/AGENTS.md`, do not add storage:

- CLI Side `apps/pixcode-cli/packages/adapters/src/context/index.ts` It's... `resolveUserInstructions` ♪ Will be used as a `scope: "user"` command source, with workspace `AGENTS.md` Read User subject (read maximum 100KB, overcut) for each session.
- So "Save is effective at all subsequent sessions" without any agreement or CLI Changes; The file is missing or the content is empty at an equal value not configured.
- ♪ Home must resolve ♪ CLI Aadapter is completely consistent: `env.HOME || env.USERPROFILE || os.homedir()`. Do Not Use `PIXCODE_DATA_BASE_DIR`(CLI Read the file without it) and do not use `PIXCODE_DESKTOP_HOME_DIR`(Agent subprocesses not recognized). ♪ e2e will put `HOME`/`USERPROFILE` Points to the quarantine catalogue, the link is natural.
- Onboarding. CLAUDE.md Migration settings-syncSee. `packages/services/src/settings-sync/settingsSyncService.ts`) Write the same document, both of which coexist: they are just ordinary reading and writing of the document.

## Service boundaries

- The power hangs on `ISettingService`:`getUserInstructions()` Back `{ content, filePath }`(When file is missing) `content` An empty string; `saveUserInstructions(content)` Atom writes back and creates as needed `~/.pixcode` Table of contents.
- ** The order of writing is guaranteed by the service (in thousands of United States dollars)CR-01)**:`saveUserInstructions` Within process FIFO Queue and hold the atomic lock of the file -`atomicWriteText` Only ensure that the old rename under IO is replaced once and only later to overwhelm the new content with the old content; Queue to close the line and write the latest draft. `getUserInstructions` Empty the writing queue and read it, and reopen it immediately after saving. Multiple Host cross-examples and send no version of this document as yet (currently a single Host on the desktop does not constitute a realistic path).
- ** Catalogue built before locking (%2)CR-01 (Return rehabilitation)**: `acquireFileLock` To Uncursive `mkdir` Create lock file, `~/.pixcode` Lock directly when it does not exist ENOENT Failure; Therefore, the creation of directories on demand must take place before the lock is removed. Desktop Host Start Up enough to write `~/.pixcode/v2`, which is difficult to meet in practice, but the order ensures any environment (e.g. CLI Home, which has never been run, can still be saved successfully for the first time. UI Level E2E Unable to construct 'Application Started But' `~/.pixcode` Missing" (starting itself creates a directory), the branch is structured in sequence.
- ** Document permissions fixed private (%)CR-01 )**: For writing `atomicWritePrivateTextFile`(Temporary documents) `0600` After rename. You can't use those without Mode `atomicWriteText`: rename for inode `0600` File will be relaxed to umask default (common) `0644`) other account-readable user commands. Fixed `0600` It will only tighten and not relax the existing mandate.
- **Bytes ceiling and Agent Read Consistency (SG-01)**: shared constant `USER_INSTRUCTIONS_MAX_BYTES`(`packages/shared/src/userInstructions.ts` 100KB, with CLI It's from the Acapter. DEFAULT_MAX_BYTES Aligning and synchronizing changes on both sides). Service `saveUserInstructions` Overstretch. `user_instructions_too_large`(Final line, protection from others) RPC Caller bypasses UI; UI Display UTF-8 Byte count (%2)`x KB / 100 KB`), ultra-restrictive save and hint to prevent 'save success but' Agent "I'm not sure what I'm talking about.
- UI ** Desktop only local entrance** rendering editor (`isDesktop`: Base services from remote control may belong to a remote source--`remoteWorkspaceServiceCollection` Put a remote source `settingService` Registers the service collection for the workspace, the file path is not a cross-machine identity, and the editor will write the wrong machine. Webend displays only the "Go to Local Desktopend Settings" guide (with the Memoory partition) localOnly Precedents), do not initiate any reading or writing. This machine file is still edited when the desktop end activates the remote workspace (the remote angent command file is a remote machine and this function is not overwritten). The interface file clearly states, "Application to your own machine." Agent Follow-up sessions; The remote device needs to be configured separately."
- Web/The remote control of mobile phones always shows only guidance to the local desktop and does not call for personalized reading and writing services; Not even the local stub thrown unsuppled error before the Bridge was just defensive.

## UI Behaviour

- Sidebar Agent The first is the Capability Group, which is located before the Memory; Icon `User`.
- External layout: Title (Setting Page Frame Rendering) Description `text-ui-base text-foreground-subtle`, do not show the "Know More" entry) The editor lays directly on the background of the page (** no card package**) and the editor is below the saving/cancellation area. Edit with `SettingsFormTextarea`(`border-input-border` Gray frame, visible under the light theme; Basis `Textarea` It's... `border-input` In light, the theme is white, invisible.
- ** Visible "Saving/Undoing" (demand-side final decision)**: under editor `SettingsFormActions` Internal saving (`size="lg"` Main button, only in dirty state and not exceeding limit) + Cancel (ghost, discard changes to save content); `Ctrl/Cmd+S` The same as saving buttons (stopping browsers from saving dialogue boxes); There is a "unsaved modification" hint for the state. The autosave + unmount flush has been achieved localStorage (a) Failure to stay ", where all the time series defects revealed by the three rounds of evaluation (the chronology of submission, unloading of the baseline competition, cross-Host temporary saving) are the result of that form; The visible saving removes the whole set of questions and does not require any back-stage temporary saving.
- **Form status ownership at the modular level outside the components CR-01**: draft, baseline, in-transit storage on `PersonalizationSection.tsx` . The module level zustand store - Unmounts the component when you save the partition, the draft in the state does not survive downer, and cannot be retried or copied after writing failed. store unloaded: if the file content is still equal to the baseline (not modified externally) when re-entering the partition, resume the draft (including failure to save, retry); When documents are changed externally, priority is given to them.
- ** Double defunct boundary (fifth round) CR-02)**:`generation` Tie `settingService` Examples of identity (connecting borders), change in the whole of the case, old connection is being reversed; `loadRequestId` Marks each request for reading (request boundary) and late old reading - new reading has started or is saved before returning - must not be applied to the store to prevent the use of old snapshots to overwhelm the new baselines and drafts that have been saved. The two versions are different time-series boundaries and cannot be shared.
- **Read the state. CR-02)**: Disabled editor before successful reading; Read Failed Show Failed Texts and Retries buttons (%2)`common.retry`) A draft baseline cannot be established for reading failed files - otherwise user input cannot be safely saved. No error is made when first entering a file, and the file is empty, directly editable.
- The editor 's natural language command does not have to wait in broad fonts (the width is only used for JSON (c) Technical content.

## Authentication

- E2E(`packages/desktop/test/e2e/settings/agent/settings-personalization.test.ts`):
  - "Personalized" is "Agent The first of these is the capacity group.
  - The editor appears directly after the click (no secondary page, no card);
  - When you first enter, even `{HOME}/.pixcode/AGENTS.md` Does not exist and shows empty editor; Enter not to create a file, click to save before creating and setting down the disc;
  - (a) Recapitulation of content from leaving and reentering the partition (the document is the only source of fact); Cancel discarding changes, and the document remains unchanged;
  - The content of the document is emptied after it has been emptied and saved;
  - Saves more than 100 KB (with multi-bytes characters) blocked and prompts to recover after returning to the limit;
  - Unsaved Draft Cross-District Switch Alive PZ-05);
  - Save in-flight Repeated partition drafts and tried to save them successfully after they failed to write timeout. PZ-06, hold with the test process `AGENTS.md.lock` Constructs a time series for certainty failure.
- Code check: typecheck, lint, architecture: check --changed.
