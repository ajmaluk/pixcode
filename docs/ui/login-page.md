# Login Page

## Reconfirmation of damage to the container

Host Confirm `credentials.json` Overall JSON, UTF-8 or the top level string record is invalid, the start page provides the "Restore the certificate" entry. Normal library, missing files, individual decryption errors, privileges and normal IO errors do not enter this process. Hints specify Oouth, handfill API Key, Bot, MCP, remote control, etc. needs to be reconfigured. Open the entry without changing the original file; Confirms that the box is cancelled and the original bytes are retained.

Confirmation of submission by `ICredentialService` Unique processing: rereading and checking the damaged fingerprints seen by users within the original inter-process file lock, confirming that they are still damaged, back-up original bytes and back-reading completeness, definitive backups exist but bytes are different, old backups are maintained and separate independent backups are created and continue only after re-reading; It then promotes recovery and atoms write to the library. Backup/substitute/writing failure shall not be allowed to delete the original. Refusal of old confirmation when fingerprints are changed or the library is valid and re-checking the state; Repeated hits should not again empty a restored or newly saved library.

`credentials.json.recovery-generation` Only random restorations are kept, and no documents are kept. Regular reading does not get writing locks, checking the serials before and after IO; Write to replace it with the time when you enter the request, and then check it when you have the same document locked. The original remains the confirmed damage before the re-propulsion subdecree is replaced by an empty library, and the reading must be strictly deconstructed and rejected and cannot be considered a valid login. All writings continue to be executed within the same document lock. The old request failed, so that the old login status could not be returned or the old value should be written into the new library. Normal co-saving uses the syntax combination in the previous lock. Restoring subrogation before vacculinity replacement; When replacement failed, it could be rechecked and confirmed, but the old request was still invalidated.

API Key login is also captured at the entrance to recover the subrogation, which will be used for the final submission of the prefix and the default configuration; Waits for the configuration lock to resume, the old login failed, and the default configuration remains as it is. `saveIfAbsent` and `deleteIfEquals` (a) As in the case of ordinary writing, catch a subrogation and obtain a back-to-back review on call entry; The writing/deleting of the old queuing conditions during the recovery period must fail, and the newly initiated condition operation will remain comparable and combined after restoration. Transfile submission continues to follow the single order of the configuration locks.

Outlook tries to keep the proof subrogation when you start. The network response, recall and all warehouse reading and writing upon completion continue to be subject to this generation and cannot be re-entitled to write for the old login after another post has been restored. Cache recovery, session validation, refreshing and withdrawal also keep the date at which each request begins; Embedded operation follows the outer layer of generations.

(a) Show saved backups and " reload " buttons after restoration is completed, and reload the login process with the same page; Do not automatically log in, do not automatically fill back up, do not trigger an updated installation. Interface shared themes, internationalization and responsive components. This restoration entrance is only allowed on this site Desktop. It's a cell phone, Crystal. RPC Keep Normal load/save/deleteDenied inspectStore/recoverStore, UI does not show the exit or the backup path of this machine. Cell phone/shared-host A credible working-space connection cannot be established when proof is not readable and should be restored and re-logged on to the computer before the mobile phone is connected; No reset entrances may be bypassed by pairing rights, and no separate mobile phone store or runtime may be built.

```mermaid
sequenceDiagram
    participant UI as recovery interface
    participant Store as credential service
    participant Lock as original credential file lock
    UI->>Store: Check container
    Store-->>UI: Damaged fingerprint (excluding original text)
    UI->>UI: Show impact and wait for user confirmation
    UI->>Store: Confirm recovery (fingerprint)
    Store->>Lock: Queue and recheck files
    Store->>Store: original byte backup, readback verification
    Store->>Store: Update recovery generation, atomic write empty library
    Store-->>UI: Success; old read-write and repeated confirmation invalid
```

Root will show if the start-up phase does not resume to the OAuth user and is not configured by model provider `WelcomeScreen`.

All application login portals are secured. `WelcomeScreen`, and reuse `LoginPanel` and API Key process to avoid manual login, start-up guides, multiple mode suppliers connecting to multiple status machines:

Errors are processed separately from the current account status for login channel metadata. `getProviders()` After success, even `getActiveProvider()` Evidence JSON (a) Damage, decryption or storage failed to read, and also to preserve the channels obtained, and to empty and finish loading the current account projection of the Hook; This cannot be the basis for claims of successful login, inclusion of evidence or reconstruction of the evidence base. Channel reading itself is still empty when it fails. Updates are based on the latest request sub-issuance, and neither the late success nor failure or closure of the event, nor the unmounted Hook request can cover the current interface status.

- Activate autodirection: `WelcomeScreen` Opened by provider availability guard
- Manual login entry: `WelcomeScreen`, open from the login operation setting the page or workspace shell
- Model supplier connection: `loginEntryRequest` It'll open. `WelcomeScreen` Automatically start the OAuth with the specified program
- Login container: Page retention `ThemeHeroVisual` Background; Login Card Use `bg-background` + `shadow-md`, keep the corner and remove the border
- Login operating areas: "Author authorized login" and "used" API Key 'buttons are as wide as login (full width), vertically organized; Brand identification to title 16px, title to subtitle 4px, subtitle to operating area 28px
- Login Title Use `text-ui-xl`, follow the unified interface font.
- The card and the bottom agreement are involved in the same vertical layout; When space is sufficient, the card is centered and the agreement is bottomed, the content area is allowed to roll vertically when space is insufficient, and the card, the entire form operation and the agreement are not subject to overlap or tailoring. The primary drag zone and desktop window control remain outside the rolling area.
- Show protocol and copyright lines at the bottom of the page: protocol text follows interface language, user protocol links are open `https://pixcode.uthakkan.in/terms`, the privacy policy link is open `https://pixcode.uthakkan.in/privacy`, both passed `IPlatformService.openExternal()` To System Browser

Finish OAuth Reconversion, Save API Key or Click API After the "jumping" at the bottom of the Key Form, the login page is closed and returned to the normal Root route.

Oouth, waiting to get authorization. URL , and then show under the wait hint "Is the browser not open? Copy the login link. Copy buttons only try to login this time `authorizeUrl` Writing clipboard; After success, hint " Copy successfully, paste and open in browser ", fails to try again. Clear old login when cancelled, failed, successful or restarted URL, cannot copy the completed link. Reuse standard clipboard for this entry API, does not change the OAuth call process.

When the OAuth starts, rotates, or returns failed, the error file passes the global toast tip; Login card saves only the " login/ cancel " operation, without rendering the Warning hint, avoiding the wrong scripts taking over the card layout.

When users click " Skip " or enter empty drafts without a model from another entry, the first page must show what is available `modelConfigMissing` Wrong banner, provide upgrades and model configuration portals. The banner projector is local, not trigger Agent Start, create, network detection or preheat failure retest; Save lawful provider/model and automatically remove the draft model once it has been hydrated.

When an empty draft is displayed at the same time as workspace / Git context header, the wrong banner must be above the input card shell as an independent signature and cannot be embedded in a round-angled card with the editor; Fixed between banners and input cards `mb-6`(24px). The visual order is fixed to "Error banners, independent spacing, selection of workspace / Git branch, input box". Desktopends and mobile phones used on the same webend DOM Order and container level; Responsive layouts can only change line breaks and density and cannot move the wrong banners to the bottom of the entry to the workspace or re-incorporate into the input card shell.

API Key login form displayed on the right when the input box is empty `Get API Key` (b) Outlink entrance; User has entered or returned API Key then hides the entry and avoids the link taking up key editing space. Link target follows the currently selected program:

- PixCode:`https://z.ai/manage-apikey/apikey-list`
- account provider:`https://account-provider.cn/apikey/platform`

First entry API When Key login forms, the default value for the program is only based on the currently excavated App `locale` Decision: CREDENTIFIC/Chinese `zh-CN` Default selection account processer, English `en-US`) Default Selection PixCode.`locale` This contains the results of the " Following the System " language preference so that the form is no longer separate to the system language or history configuration. The rule is only responsible for initialization of the form; The current selection should not be overridden by a language broadcast after the user manually switches the program.

The outer chain must pass. `IPlatformService.openExternal()` Open, keep desktop-side shell and web-ends `window.open` Act in the same way. The input box retains the type of password and the ability to return the car, and the link button is used only to jump to the key and not to participate in the saving process.

API Key login sheet cancel button displays the Skip Link button at the bottom. Skip writing only to the current selection program `providerFamilyDomain`,`providerFamilyDomainUpdatedAt` and `providerFamilyDomainMigrated`, for the confirmation of an account files; It's not saved. API Key, don't trigger. API Key login success event without change `modelProviderFamilyModes`. Skip written fields is only a pre-entry selection: the account number entered by Oouth will not be used when the family and the family has not saved the connection selection (e.g. skip the selection) PixCode The login will be completed and the recovery will be converted to a family number available. [Login Scheme](../pixcode-login-rework.md) middle "Current account cannot be used and has not saved the connection selection `providerFamilyDomain`The article.

A new user goes straight to the path after autodirection has been started: if no workspace is opened, Root uses Main injections to review transfer router, if necessary `fileService.ensureConversationWorkspace()` I'll make sure of that. `<dataBaseDir>/.pixcode/workspace/default` There. The workspace provides real cwd, but UI keeps "no item selected" and the user can talk directly without passing the item selection page. If the user skips the login and is still without a model, the first page of the draft is shown by the previous rule `modelConfigMissing` A banner.

Manual login and model supplier connection completed and closed only `WelcomeScreen` and back to the original interface, do not create the default workspace.

Library checking and restoring local message Port attachment, which allows only the current Disktop, cannot be accessed from any network RPC Call. ServiceCollection Default refusal when publishing a certificate channel inspectStore/recoverStore, only Host gives visible presentations to the desktop of this machine local-desktop The recovery strategy retains both approaches. Web Server, Source Server Core. `/ws`,`/ws/host`, compatible with remote end stdio, and mobile phones and remote/source-settings Attachment only keeps normal load/save/delete; Return when Refuse Recovery `feature_disabled`, does not return damaged fingerprints or backup paths, does not change original files or restore surrogates. Ordinary clients can not obtain restoration rights without receiving their own host capacity, counterfeit mode or re-allocation. Connected continuous/replayable The model is still working under the original contract and cannot serve as the basis for the authorization for the restoration of the warehouse; No remote restoration or independent identity system is added this time.

| Launch entrance                          | Connect/ Identity                                        | Archiving and Restoration                                  | It's a regular reading and writing. |
| ---------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------- |
| Window Host MessagePort                  | Desktop + local scope                                    | Visibility allowed, fingerprints and backup still required | Reservations                        |
| Window Host attachment                   | Cell phones, remote, source-settings Unknown             | Reject                                                     | Reservations                        |
| Web Server / Source Core                 | Normal `/ws` It contains a pattern of forgery.           | Reject                                                     | Reservations                        |
| Web Server / Source Core                 | `/ws/host`, including self-intentioned valid instruments | Reject                                                     | Reservations                        |
| Server stdio / R3 compatible proxy-stdio | SSH or other remote channels                             | Reject                                                     | Reservations                        |
| Other ServiceCollection Release Entry    | Unvisible grant-in-home recovery strategy                | Default Rejection                                          | Reservations                        |

The issuance, expiry and one-time consumption of the instrument follows the existing connection contract and the document is not reinstated as data at this time. Main fixed replayable mode for mobile phone input; The current recovery strategy is not from the client RPC Parameters read. Source settings represent only remote services and cannot be used to re-establish remote access.

Purely attributed return and complete login submission for sharing pending low capture certificates. Once the library has been restored, the only attribution to the old flow must be refused and cannot be written to the new library `oauth:login_attribution`; Retains the existing case failed, and the new flow still saves the attribution. This is a late write-off without changing the attribute field, login status or network restoration privileges.

## Login Page Layout Return

`auth-config/login/manual-review/pending/login-page-layout.test.ts` Overwrite PixCode Light / PixCode Dark, Chinese / English, 1280 x 800 desktop, 390 x 680 narrow screen and 640 x 400 short window, entry into default login and extension API Key state. (b) The assertion that the card is borderless and shaded, that the title and operating space are 28 px, that the control is not spilly horizontally, that the card does not overlap with the agreement, and that the bottom of the scrolling agreement is visible; Keep the screenshot for manual acceptance. The narrow screen is the same renderer size imitation and is not equivalent to a physical phone or a Web end acceptance. New example to keep pending, not automatically correct.
