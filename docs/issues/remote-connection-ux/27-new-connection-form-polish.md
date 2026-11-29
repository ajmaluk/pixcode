# 27: Create new connecting sheet sheet and colour

Status: done

**Parent:** [#01 — Remote connection interaction and visual experience optimization](01-remote-connection-ux-optimization.md)

**Spec:** [Remote device connection UX specification. RDUX-27](../../architecture/remote-device-connection-ux-spec.md#new-connection-form-rdux-27-2026-10-14)

**What to build:** Setup entry "New Connection" and item/chat portal "New" SSH Connect'shared forms, adjust head, type, SSH config import, field layout, paste split, intercalibration, Docker/WSL Tips, colours and footers. Change UI Layer only, not connecting processes, protocols and `useRemoteConnectionForm` is the syntax of the state.

**Blocked by:** None. Reuse [#17](17-typed-remote-device-addition.md) , and the list of entry categories.

## Acceptance criteria

- [x] Sets the entrance without steps and narratives, entitled "New Connections", to preview the connection targets in real time under the heading; Keeps a three-step step bar and displays the type labels next to the title.
- [x] type toggle to a segment control with an icon, and the selected item uses the corresponding type colour; The authentication mode, the Docker input mode, is neutral.
- [x] Set the entry from SSH config Imports 'opens searchable bomb layers and displays associated labels when selected; x only remove association and retain the filled value; Disable when Host is not available; Reads that failed to display a warning and can be filled by hand. No aliases are shown at the item/chat entrance.
- [x] (a) The host is in the same line as the port; (a) User names are unique; Advanced options are separated by no-false lines.
- [x] Host Box Paste `user@host`,`user@host:port`,`ssh user@host -p N` This post is part of our special coverage Global Voices 2011. Other content as it is pasted; Paste unassociated aliases.
- [x] (a) Focus on the host when it is opened; Imports the focus of the field after it is empty.
- [x] Validation error shown below field and associated `aria-describedby`, focus on the first error field, and the footer does not verify the text; Edits the connection window to reuse the same verification function and inline error.
- [x] Docker / WSL Delete the top paragraph; Docker is not available to display a warning card, and there is no running container to display neutral tips.
- [x] Sets the right alignment of the entry footer; Item/chat portal returns to the left, connects right.
- [x] The edge of the bullet window is fixed at 10% of the window, and the upper edge is not moved when the authentication method or type is switched.
- [x] The English, English, English, English, English, English, English and English are all available in full; Keep all existing testids, add `remote-ssh-config-import`,`remote-ssh-config-alias-chip`,`remote-new-connection-preview`.

## Verification

- UI Monometry:`parseSshPasteTarget` Table testing; `collectRemoteFormFieldErrors` Rules; Form header, type switch, import/association label, paste, focus, internal connection check, two entry footers and edit bullet windows.
- Desktop E2E: Update `conversation-session-settings-connection-completion`,`conversation-session-ssh-remote-three-screen` and `conversation-session-remote-accessibility` (a) The claims affected by them; Case keeps sending.
- Type check, Lint, architecture door lock, single impact measurement.

## Deferred verification

- [ ] Windows Real WSL Found and manually added.
- [ ] Web/cell phone remote access is back to the end of the end.

## Completion evidence (2026-10-14)

- Achieved: head preview and step note `RemoteConnectionWizardChrome.tsx`; Type Switch, Import and Footer `RemoteConnectionDialogContent.tsx`; Fields, Division Controls, aliases layers, pasting splits and inline errors `RemoteConnectionFields.tsx`; Verify Unique Source `collectRemoteFormFieldErrors`, Preview `formatRemoteDraftPreview` Paste Parsing `parseSshPasteTarget` Yes. `lib/remoteConnectionWizard.ts`; Type Colour Source `REMOTE_KIND_PRESENTATION`. Edits the connection window to remove the field verification and replaces it with the same function.
- No entry selected for the segment control `focus-visible:bg-hover` prompt keyboard focus: Global style from `2bb283f474` Disabled Focus outline / box-shadow.`settings-connection-completion` The original outline asserted that it was bound to fail after the submission, and was replaced by the assertion `:focus-visible`.
- Authentication:`pnpm typecheck`,`pnpm lint`(0 errors),`pnpm architecture:check --changed`(0 images), new and affected UI single-tested. Local macOS Desktop + Monochrome Linux SSH Container Run `conversation-session-settings-connection-completion.test.ts`, all 2 items were adopted, including the unreading and focus in an empty form, import of associated labels and focus, head previews, unmoved edges to switch authentication, paste splits, Docker type colours and description paragraphs deleted, and screenshots covered English, deep themes, 1440 / 480 px.
- `conversation-session-ssh-remote-three-screen.test.ts` Import buttons, initial confirmation, device additions pass; And then it was... E2E The environment is blocked by "out-of-date" bullet windows, which have failed to link offline and close off.
- `conversation-session-remote-accessibility.test.ts`: Form keyboard segment (with segment controls) `:focus-visible`(a) Adopt; Then, for example, you wait to set the entry to the directory screen, which conflicts with the #16/ #17 settings (connect log displays already) `remote-connected`) is an established claim that has expired and that the promissory note has not rewritten the second half of the paragraph. The new "open-or-focus host" assertion is in the second half of the period and has not been implemented.
- Single measure of root impact (%)`--base f67f7570ba` 1393/1395 was adopted; `packages/services` 3 sets of endpoint claims (`z.ai` vs `z.ai`) At Baseline `f67f7570ba` The same failure was not related to the promissory note.

## Follow-up fixes (2026-10-14)

`870fc0e012` Rebuilded: Port is constructed when empty `port: 0`(Construction rereading and verification of the trim values); Paste Parser `ssh://user@host`,`user:password@host` Undo an error username (username excluded) `:`,`/`, paste as it is); Docker empty pull fixed to show "Select the vessel in operation" (restoration of cause case); The focus is on the recommended host when opening the edit window from the "Modified Host" (only focus fields with an incorrect description). UI Single-scale coverage of four; Desktop E2E Add RDUX27-1.
