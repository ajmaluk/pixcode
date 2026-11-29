# Agent Reply Language (Behavior Settings)

## Behaviour

- User enters a language (free text, for example) in the Setup of Behavior and Tool & Response Language `简体中文`,`English`,`Português (Brasil)`). Agent The main thread answer in this language.
- Leave a blank (default) not to announce, model follows the talking language. Interface Language(s)[Interface Language](ui-locales.md)) does not affect the language of response.
- Language does not advance stym prompt. It's one. `language` Enter the attachment, to be added only if the value changes. The system prefix remains the same, prompt cache does not lapse.
- The round of midway settings is changed to take effect at the next time the attachment is collected (after the full batch of the tool, or the next entry).
- After emptying the settings, if the most recent announcement is in a language, add a cleanup bulletin to change the model to follow the user language.
- This post is part of our special coverage Syria Protests 2011. The last such announcement was not repeated.
- Language announcements are not received by non-mainline links such as subagent, workflow actor.
- The title of the session and the headline of the summary are generated in the language of the most recent bulletin; There are no language bulletins in history or, most recently, to follow the user language when clearing the bulletins.

## Set the entrance

- Location: Set up the action and tools for the second group, first row. Single-line input box with a maximum of 256 characters (`REPLY_LANGUAGE_MAX_LENGTH`).
- (b) to be saved on loss of focus or return; The return of the input method type is not submitted. Esc restores the saved value. Remove the tailing spaces before saving them; This post is part of our special coverage Global Voices 2011. The empty value means removal,`setting.json` to delete the field.
- Save failed: Bullet toast, enter box to restore the saved value.
- Only Desktop displays input frames on this machine. Web Remote Control (with cell phones) displays the hint "Please Set Up on this machine" and does not initiate writing.

## The only source and the timing

Each window has its own Local Host()[Runtime Boundary](../agents/runtime-boundaries.md)). The value is held by Main and sent to all windows, or only the window that initiates the saved can get a new value.

```text
Setting page input box ──Out of focus / Enter──► platform.setReplyLanguage(raw) (IPC pixcode:set-reply-language)
Main.applyReplyLanguage
   1. value = raw.trim() || null
   2. Write setting.json (mainSettingService.update; set schema verification ≤256; null delete this field;
      File lock and write serialization of each Host). Illegal or failed to write to disk → Throw to setting page, memory remains unchanged
   3. currentReplyLanguage = value (the only source of real-time values)
   4. reply-language-changed ──► Local Host memory for each window
   5. settings-changed ──► Refresh settings snapshot in each window
Main startup: read the initial value from setting.json before spawning any Host
New Host: InitLocal carries the current value; subsequent changes go through the same port as InitLocal and arrive in order

CLI main thread collectInputAttachments (first round/after complete tool batch/remove guide after plain text reply)
   ├─ session/readReplyLanguage (CLI→Host reverse request, Host responds synchronously from memory, no IO is performed)
   │ Issued concurrently with current environment reading; timeout 2s
   ├─ string → escape and then set the text template; add it only if it is different from the most recent language announcement in history
   ├─ null (no setting) → Add a clear announcement when the latest one is a language announcement; do not send it when there is no announcement or it has been cleared.
   └─ Reading failure (timeout, disconnection, cancellation, verification failure) → result is unknown, skipped, and the announced language will not be changed.
```

- Saved twice in a row:`mainSettingService`, and the last memory equals the value of the last one.
- Cold Restart: Host first gets the value from InitLocal, then spawn CLI, CLI I'm not reading "not loaded yet" and I'm misadvertising the clearance announcement.
- Host Disappears CLI Sending language changes. Only those sessions that are in progress are drawn up; Free, Dormant Sessions and Free CLI The process is not readable.
- "What has been announced" depends on history, and cold recovery does not require extra status.
- `PIXCODE_CLIENT_LANGUAGE`(spawn injections, for `X-Client-Language`) Follow the language of the interface, not related to the language of the response.

## Host Response

| Host                                                                                   | Response                               | Basis                                                                                                                                                                                |
| -------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Desktop, Windows Host (with cell phone connection, machine, Bot, automation, Off-Peak) | The value in the Host memory or `null` | By Main via InitLocal and `reply-language-changed` Send                                                                                                                              |
| R3 SSH/WSL/Docker Source Server daemon                                                 | `{ language: null }`                   | Set page writer only `setting.json`; Remote reading of your file will not be consistent with settings (Memory switches have had the same problems) and is not supported at this time |
| Web + Server                                                                           | `{ language: null }`                   | Web does not provide input frames                                                                                                                                                    |
| Old version desktop-attached stdio remote                                              | `{ language: null }`                   | Ibid.                                                                                                                                                                                |

Dependence on injection: only Desktop Host to `createLocalServices` Injection `resolveReplyLanguage`,`pixcodeAgentService` Use it to answer. Host not injected, answer them all. `null`No reading. `setting.json`.

## Agreements

`session/readReplyLanguage`(`packages/shared/src/pixcode-protocol/index.ts`):

- Params:`{ sessionId }`,`.strict()`.`sessionId` Only for track with logs.
- Result:`{ language: string | null }`,`.strict()`. String does not empty after removing the end space, with a maximum of 256 characters.`null` indicates that there are no settings.
- Timeout:`PIXCODE_REPLY_LANGUAGE_REQUEST_TIMEOUT_MS = 2_000`.
- Host handles it before the workspace route is guarded: value is of the Host class, not by the workspace route; After the guards, they serve a lot of workspaces. CLI It'll be rejected by mistake.

The method is in the old protocol document: CLIHost Reverse Request (if `subagents/readRuntimeConfig`,`session/requestRuntimePreferences`) exists only at this level; It reads Host settings, not chat skills, not allowed [PixCode Protocol](../pixcode-protocol.md)"The old deal doesn't take on the new chat power."

## CLI Announcements

Text (provider visible, English);`<Language>` Set value after conversion:

```text
# Language
Always respond in <Language>. Use <Language> for all explanations, comments, and communications with the user. Technical terms and code identifiers should remain in their original form.
Maintain full orthographic correctness for <Language>, including all required diacritical marks, accents, and special characters. Never substitute accented characters with their ASCII equivalents (e.g., never write "nao" for "não", "fur" for "für", or "loeschen" for "löschen").
```

- Transposition: Before inserting the text, insert `&`,`<`,`>` Convert `&amp;`,`&lt;`,`&gt;`, the control character (`\x00-\x1f`,`\x7f-\x9f`,`\u2028`,`\u2029`) to be converted `&#N;`. User input cannot be broken `<system-reminder>` tab, or insert an additional paragraph instead of a row. Quotes are not transposed.
- Source Name `language`, durable reminder; Support MCS Time to go. mid-conversation system, otherwise it's user side `<system-reminder>`.
- Order: Environment model output_style_intractions formation. The gate control for the bulletin is the same as that for environment, model. `env_info`) and only `main_turn`; Pull just to see. `main_turn` with the port injected.
- Clear the text of the bulletin:`The language preference was cleared. Match the user's language.`. Only Host Answers `null` And the last one. `language` The announcement is made in a language.
- Reading failure is not considered clearance: failure is temporary, as it will cause the next reading success to be announced again, the same value vibrates and prefixes unstable.
- Commaction Annex: Reserved already `language` (b) Do not repeat it, otherwise repeat the last previous article of the Compact; The last one is not repeated in the clean-up bulletin.
- Context consists of a non-relay (not an IO), which is less than a language announcement to be issued.
- Title: From the latest `language` Invert the text of the bulletin by template `<Language>`, and it is used to re-establish the body, which is the same word for word as the original text (Annexes metadata only have a source name and no other language). When it works, put the rules in place. `Use the user's primary language.` Replace `Write the title in <Language>. Keep technical terms and code identifiers in their original form.`. The title of the session is the same as the header of the summary of the mission. The most recent is to keep the original rule in the absence of an announcement of clearance or history.
- Headers are not read to Host, only history, so depend on scheduling timing: protocol path `shouldRefreshBeforeModelRequest()` Constant `true`, the title of the first round was delayed until after the end of the first round, when the first round of bulletins was in history.`/goal` The title of the first round will not be postponed and will be carried out in conjunction with the first collection and may be generated in accordance with the original rules.
- TUI With headless no host, no draw port, no announcement; TUI It's... `/language`(`/locale` The aliases remain unchanged.

## Failed and Compatibility

- Pull failed (timeout, cancellation, break-up,`-32601`, the result verification failed) will only skip this bulletin and will not affect the current round of implementation; Next time collect and retake. No Cache failed.
- CLI Published in the same version as Host, there is no misalignment, and Host in production always responds to this request. Test double to respond to only partial reverse requests (return) `{ language: null }`Otherwise, every collection must be overtimed.
- Old CLI Restore Belt `language` Publicity sessions: Unknown sources are treated according to the established rules of the old version.

## Known Limits

- R3 Remote, Web + Server is not supported, and the model responds in the dialogue language. The settings can then be synchronized to the remote Host memory in a dynamic workflow user mode. CLI Still pull.
- Share a response language for all sessions of one Desktop; Cell phone even uses the Desktop settings for its own workspace.
- Direct hand change. `setting.json` It's... `replyLanguage` Reactivate App to take effect: real-time value only from Main memory.

## Authentication

- CLI:`apps/pixcode-cli/packages/core/tests/runtime-context-announcements.test.ts`(First bulletin, no repetition, rereading after batching of tools, failure skipping,`null` Clear, subagent not read, sequence, transpose, reverse round-trip, restatement and clean-up, title rules;`apps/pixcode-cli/packages/bootstrap/tests/reply-language-reader.test.ts`(Request parameters versus timeout,`null` Map, error as it is thrown to core.
- E2E:`packages/desktop/test/e2e/conversation-session/context/conversation-session-reply-language.test.ts`(RL01–RL09, non-MCS and MCS I'll see you at the entrance. `packages/desktop/test/e2e/settings/agent/settings-agent-behavior-reply-language.test.ts`(SAB04); Both have been corrected. RL is here. `conversation-session/**` Down with the CI. conversation-session The operation of the inventory; SAB04 Not on the CI list; Neither did Docker access. Corrected `settings/agent/settings-agent-behavior.test.ts`(SAB01/SAB03) Synchronizes the classification list and layout of this line.
- Web Remote Control: Browser Receiving and Inspection, Confirming the Displayer Hint (Deep Theme).
