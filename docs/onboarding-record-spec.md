# Onboarding Record Local Persistence Spec

> Branch: `prototype/onboarding-suggestions`
> Status: Implemented (local storage stage; server upload interface TBD, reserving `uploadState`)

## 1. Background and Goals

New-user onboarding (OccupationOnboarding, a three-step wizard: occupation / mode / preferences) currently writes preferences only on completion to
`~/.pixcode/v2/setting.json` (fields such as `onboardingOccupation`), without an independent "onboarding completion record".
The product needs:

1. Persist information collected across the three pages to an **independent local JSON file**, later opened for server upload;
2. Anchor records by **device id (deviceMid)**, supporting **multiple user ids** (multiple people logging in on one computer)
   and **no user id** (apikey use, not logged in);
3. Onboarding auto-displays only to identities not yet activated on this machine: when they have neither answers/eligibility decisions nor created real
   Tasks/Sessions; existing users with local Tasks are silently recorded as `existing_local_user`, and users closing onboarding are
   recorded as `dismissed`, neither shown repeatedly afterward.

## 2. Data Structure

The schema is defined in `packages/shared/src/onboardingRecord.ts` (types + zod, an independent peer file,
not merged into `validationAppSettings.ts`):

```ts
interface OnboardingRecordEntry {
  userId: string | null; // OAuth user_id; null for apikey/logged-out
  occupation: string; // developer | ... | other (non-empty string, forward compatible)
  interfaceMode: "coding" | "office";
  memoryEnabled: boolean;
  proactiveSuggestionsEnabled: boolean;
  completedAt: string; // ISO time
  uploadState: "pending"; // Reserved: change to "uploaded" after successful upload
}

interface OnboardingRecordFile {
  version: 2;
  deviceMid: string; // Fixed at first write, unchanged afterward
  entries: OnboardingRecordEntry[]; // At most one per userId (including null); recompleting onboarding overwrites the old entry (resetting to pending for upload after overwrite; reads tolerate legacy duplicate files by taking the last)
  decisions: Array<{
    userId: string | null;
    status: "dismissed" | "existing_local_user";
    reason: "user_closed" | "existing_local_task";
    decidedAt: string;
  }>;
}
```

`entries` remains questionnaire answers and the later upload queue; `decisions` expresses only local display eligibility and does not enter answer upload.
v1 files undergo no startup migration: reads treat them as `decisions: []`, and the next business write naturally lands as v2.

**Skip semantics**: skipping is an explicit answer. When a page is skipped, that field records `null` (occupation page skipped -> `occupation: null`; mode page skipped -> `interfaceMode: null`; preference page skipped -> both booleans record `null`), distinguished from "explicitly selected a value". Settings-side skips still land conservative defaults (occupation `other` / preferences off), with distinction reflected only in this record file.

Storage location: `getAppConfigDir()/onboarding-record.json` (that is, `getDataBaseDir()/.pixcode/v2/`, default `~/.pixcode/v2/`; with user-customized data directories it follows dataBaseDir, consistent with device-level data such as telemetry-state.json. Note the difference from setting.json -- setting.json stays fixed in home because startup guidance must read dataBaseDir from a fixed location). Atomic writes.

## 3. Association Semantics

```
+----------------+          +---------------------------+
| deviceMid      |<---------| onboarding-record.json     |
| (locally stable)  |          |  version: 2                |
+----------------+          |  entries: [                |
                            |    { userId: "u1", ... },  |  User A logs in and completes onboarding
                            |    { userId: "u2", ... },  |  User B later logs in and completes onboarding
                            |    { userId: null, ... },  |  Logged-out/apikey completes onboarding
                            |  ]                         |
                            +---------------------------+
                                           |
                                           | Later upload (interface TBD)
                                           v
                                  Server (payload carries deviceMid + userId)
```

- `deviceMid` is passed by the renderer through `platform.getDeviceId()` (on desktop, the userData path SHA-256,
  stable) into the service; after persistence, the **value inside the file** is authoritative and repeated writes do not change it.
- `userId` is completed inside the service through `oauthCredentialRepo.loadActiveUserProfile()?.id ?? null`,
  without the UI directly touching the OAuth layer.

## 3.5 Login Claiming (claimAnonymousRecord)

The same person "answering once logged out -> logging in" must not be treated as a new user for repeat onboarding: before judging a logged-in user, claim first --
when that userId has no entry while an anonymous (null) entry exists, **transfer** the null entry to that userId (rewriting,
without copying, avoiding one onboarding behavior producing double entries that pollute upload statistics).

```
[] -> answer logged out -> [null]
  -> log in A: transfer -> [A] (no longer triggers onboarding)
    -> answer logged out (anonymous) -> [A, null]
      -> log in B: B has no entry -> transfer null -> [A, B]
        -> switch back to A: A has an entry -> unchanged
```

- Claiming covers both answer entries and eligibility decisions, occurring only when the logged-in user has neither;
  logging in A in the [A, null] state is an idempotent no-op.
- The anonymous state retriggering onboarding after losing its record is expected (that state genuinely has no record of its own).
- The UI must await claiming completion before shouldOnboard; otherwise reading the pre-claim file misjudges onboarding as needed.

## 4. Trigger Rules (shouldOnboard)

```
Startup / login-state change (zustand user changes)
        |
        v
 resolve userId = loadActiveUserProfile()?.id ?? null
        |
        v
 entries or decisions has a userId match? -- yes --> do not trigger
        | No
        v
 Local usage evidence exists (any hit means existing user)? -- yes --> write existing_local_user, do not trigger
        | No
        v
 Trigger onboarding (completion writes entry; closing writes dismissed)
```

- Logged-in users match exactly by `userId`; logged-out / apikey matches by `userId === null`.
- **Usage evidence (2026-10 revision) is judged by "any hit", checking three sources in order**:
  1. The device-global tasks-index contains any Task (`includeDeleted: true`, including deleted tombstones --
     existing users who cleared their task list do not lose eligibility through deletion);
  2. The agent session database (default `~/.pixcode/cli/db/db.sqlite`, expanded by homedir and not migrating with
     dataBaseDir; see the next item for env/configuration overrides and non-mirrorable skip rules; a read-only SQLite query finds at least one row in the
     `session` table);
  3. The legacy task snapshot directory (`{dataBaseDir}/.pixcode/v2/sessions/`, including `.deleted.json`) is non-empty.
- **Why tasks-index alone is insufficient**: the index is a derived projection of the session synchronizer, which begins backfilling only after the agent/provider
  is ready; judgment executes exactly when login completes and the main UI mounts, before backfill. An empty index does not mean no history
  (2026-10 online case: after a dev data directory index rebuild, judgment at the login instant saw an empty index and an old user was mistakenly shown onboarding;
  later forensics confirmed all historical task rows were in WAL and persisted only after judgment).
- **Session evidence must query session-database rows and cannot be replaced by file existence or the cli/sessions directory** (review CR-01):
  file existence does not mean sessions exist (empty/newly created databases); `cli/sessions` is a workflow file-output directory
  (`script-workflow-tool-port.ts`), and using it as evidence would misjudge new users who used workflows as existing users.
- **Session-database paths mirror only location sources the host can deterministically replicate; indeterminate cases skip as "unknown"** (review
  round three CR-01: the host does not replicate complete CLI resolution rules -- relative paths follow agent workspace cwd and
  project-level configuration overlays by workspace, neither mirrorable by the host). Mirrorable sources in order:
  1. Env `PIXCODE_SESSION_DB_PATH` / `PIXCODE_SESSION_DB` (with both aliases present, take the latter by env key order,
     consistent with CLI env adapter override order);
  2. `storage.sessionDbPath` in `~/.pixcode/cli/config.json` (CLI `createConfig`'s
     default user config location is in home and **does not migrate with App dataBaseDir**);
  3. Default `~/.pixcode/cli/db/db.sqlite` (`~/` expanded by homedir).
     Only absolute paths (including `~/` expansion) serve as evidence locations; relative paths -> unknown -> skip this evidence source
     (continue checking the legacy snapshot directory), without guessing by host cwd. Configuration read/parse failures (non-ENOENT)
     throw: when configuration cannot be read, the session-database location is unknown, and guessing defaults would miss existing users with custom session databases.
- The session database is queried through a read-only connection; rows in uncheckpointed WAL are equally visible to read-only connections, unrelated to backfill timing;
  a missing database file (stat ENOENT) counts as no evidence, while **other exceptions (EACCES/ENOTDIR, etc.)
  throw** for the UI to conservatively judge no popup (review CR-02: existsSync would swallow permission errors into false, violating
  the "unknown result, no popup" convention).
- The current version has no reliable Task creator identity attribution, so any source hit treats the current record-less
  identity as an existing user.
- Manually opening onboarding by shortcut (`newUserOnboardingOpen`) is unrestricted by this rule, and saving appends records the same way.

## 5. Service Interface (IOnboardingRecordService)

| Method                           | Description                                                                                                                             |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `appendRecord(deviceMid, entry)` | Creates the file and fixes deviceMid if absent; appends if present; warns and rebuilds if corrupted; userId is completed by the service |
| `shouldOnboard(deviceMid)`       | Trigger judgment; writes existing_local_user when Tasks already exist (see section 4)                                                   |
| `dismissOnboarding(deviceMid)`   | Writes dismissed when first onboarding closes; no-op when answers already exist                                                         |
| `getRecords()`                   | Reads the whole file (for later upload)                                                                                                 |
| `clearRecords()`                 | Deletes the file (for debugging)                                                                                                        |

The RPC exposure pipeline matches settingService: `ServiceChannels.OnboardingRecord` ->
descriptor -> `createLocalServices` registration -> `RemoteServiceAccess` getter -> UI hook.

### 5.1 Service Connection for Mobile Remote Workspaces

Remote workspace service collections must expose `onboarding-record`, sharing a source with that entry's settings/OAuth.
Under R3, SSH/WSL/Docker and Server uniformly use Source Server full forwarding
([R3 main spec section 8.1](./architecture/r3-source-server-remote-architecture.md#81-authority-table)),
with settings/OAuth both held by Source, so all four transports connect to Source's own record service;
do not borrow the window Local Host's records, build separate per-project record services, or copy records.

```text
Mobile creates a remote task -> new workspace attachment -> mobile allowlist -> onboarding-record RPC
  SSH/WSL/Docker/Server -> Source's original service -> Source identity (Provisioning-issued OAuth), records, and task index
```

`onboarding-record` is a required channel in `RemoteWorkspaceRpcContract v1` and is inside the
`web-remote-replayable` attachment allowlist; missing allowance makes mobile calls time out, with the same effect as missing registration.

The fault cause was the remote service collection missing this channel registration; after mobile remounted Root, calls failed and fell back to
settings judgment, mistakenly showing onboarding. The fix only completes service assembly; onboarding trigger rules, settings-failure fallback, Root remounting,
and desktop-continuous/web-remote-replayable task transport semantics all follow existing implementations.

Regression coverage: with existing records but no settings occupation field, mobile entering a remote draft shows no onboarding; first-time users still see it,
and rebuilt connections after closing remain closed; remote collections use Source's record service and cannot misread desktop records. Service assembly tests
verify read/write routing and error propagation through real RPC; browser regression uses the real onboarding component, service assembly, and mobile allowlist,
with task entries and transport environments using isolated fixtures, not substituting for real-device pairing or SSH/WSL/Docker transport end-to-end acceptance.

- RPC regression: `packages/desktop/test/hostRemoteWorkspaceServices.test.ts`,
  `packages/desktop/test/windowHostAttachmentRpcPolicy.test.ts`.
- Browser candidate case (pending manual review):
  `packages/desktop/test/e2e/remote-control/connection/manual-review/pending/mobile-remote-onboarding.mjs`,
  Run `pnpm exec tsx <case-path>` from the repository root.

## 6. UI Integration (OccupationOnboarding.tsx)

- Onboarding action copy must be completely defined in the Chinese and English language packs and must not fall back to raw translation keys:
  `start` is “Get started”, `continue` is “Next”,
  `saving` is “Saving…”, `back` is “Back”, and
  `error` is “Failed to save. Please try again.” / “Failed to save. Please try again.”.
  Regression tests cover both languages for the five keys above, ensuring later telemetry can also reuse valid button copy.

- Top navigation uses equal-width left/right columns and a centered progress column: back on the left, step progress in the exact center, close on the right, with buttons vertically centered and equal left/right outer margins; hiding back on the first step retains its column without moving progress.

- Occupation option icons use 20px (size-5), and selection circles remain 16px.
- Skip and next button font sizes uniformly use text-ui-base (default 14px).

- Layout: the desktop two-column layout is provided uniformly by the outer layer with 4px surrounding whitespace and column gaps; the right illustration panel reuses main-UI corner rules
  (Windows 5px, macOS 26+ 12px, older or unknown macOS 6px, other platforms 12px).
  Left occupation, mode, and preference selection cards uniformly use first-layer container corner rounded-xl; this page, per design requirements, unifies next, previous, skip, close, and other buttons to rounded-xl, consistent with selection cards, without modifying global button default corners.
  The right Hero overlays a 1px theme border, follows panel corners, takes no layout space, and receives no pointers.
  Hero uses a left-aligned brand-introduction layout: logo, title, and subcopy share a left edge, the content group is vertically centered, and maximum width is 640px.
  Panel left/right whitespace varies between 64-72px with window width, top/bottom whitespace remains 32-72px, logo-to-title spacing is 40px, and title-to-subcopy spacing is 24px.
  Narrow screens follow the single-column form and original scroll boundaries without showing Hero; short windows allow panel scrolling.
  Hero display copy uses independent font sizes per this page's design: the title varies between 24-48px with content-area width, semibold, 1.15 line height, staying on one line; subcopy is 16px with 26px line height, English sentences explicitly break after periods, long sentences in narrow windows may still wrap naturally, and it does not scale with UI font size; the title follows Hero theme text color, while dark subcopy uses light blue-gray for contrast.
  Hero copy aligns with the official site's brand title: English “Simple, Fast, Vibe‑Ready!”, Chinese “Simple, fast, full of atmosphere!”; subcopy centers on multiple agents completing complex goals and control from anywhere, in a short version suited to the onboarding panel.
  The content-group top directly reuses the initialization page's brand icon component (including size, black gradient base, stroke, and corners), without theme inversion; the onboarding page disables animation while the initialization page retains its original animation.
  The onboarding logo's black base and white letter mark remain still, adding only a faint white sweep inside the 1px rounded border, with the light tail covering about 120 degrees and circling in 5 seconds, with a soft tail and no peripheral halo; reduced motion hides the sweep.
  The background references only welcome-area Hero blue theme values (dark: deep blue-black and cyan-blue; light: ice blue-white and sky blue),
  overlaying an independently implemented flowing WebGL light field (referencing Mesh Flow 6's visual direction, not official preset code), preserving the original flow field, opacity, and speed while replacing only base colors and light-band RGB; it does not overlay Hero static halos or blend modes.
  Remove orbital lines. The main waveform cycles in about 3 seconds; the background receives no pointers, runs only on visible desktop panels, at most 24fps,
  with rendered long edges no larger than 960px. Reduced motion fixes the frame, hidden pages pause, and unmount releases GPU and listener resources;
  when WebGL is unavailable or context is lost, show the theme static base color without blocking onboarding.
  Acceptance covers dark/light themes on desktop large screens, short windows, and mobile widths, with content neither overflowing nor obscuring navigation.

- Display gating: `requested || (needsOnboarding === true && !dismissed)`;
  `needsOnboarding` is the asynchronous judgment result. **Judgment must not block the main UI indefinitely**: existing users
  (settings already has `onboardingOccupation`) enter the main UI directly without waiting for judgment; suspected first-run users wait at most
  3 seconds. `appendRecord` likewise has a 5-second timeout, so missing channels never make the save button spin permanently.
- Fallback judgment semantics (2026-10 revision):
  - **3-second timeout -> conservatively judge "onboarding not needed"**. The original implementation fell back to settings judgment on timeout, but the fallback closure evaluated at
    the effect's first run, when settings were necessarily unloaded (`useSettings` initially null), making the fallback value
    always "onboarding needed" -- old users whose cold-start judgment RPC exceeded 3 seconds (startup congestion, slow first tasks-index SQLite open,
    slow ws/relay pipelines) were mistakenly shown onboarding, which flashed away when the real result arrived after already counting as an exposure event.
    Timeout means only "result unknown" and must not disturb users on that basis; real results override normally when they arrive (real new users'
    onboarding merely appears a few seconds later, with the main UI first).
  - **The 3-second release budget is separate from judgment rounds**: judgment reruns triggered by settings-load completion or identity changes
    only refresh judgment context without re-granting main-UI blocking time. The deadline is established in the first undecided judgment round
    and shared across rounds; reruns use only remaining budget, and budget exhaustion immediately releases conservatively -- total main-UI waiting does not exceed
    the first round's 3-second cap. The budget ends after a judgment result is produced (real result / conservative release / failure fallback / user completes
    onboarding); once a judgment result exists, later rounds' timeout fallback no longer takes effect and must not flip an already-released
    main UI or in-progress onboarding.
- **Judgment failure (rejection) or service unavailability -> uniformly conservatively judge "onboarding not needed" (2026-10 second revision)**.
  The original implementation fell back to settings judgment (`!onboardingOccupation`), but that fallback judged "existing old users who never completed onboarding"
  as needing onboarding -- conflicting with "old users must never be shown it" -- and settings snapshots were necessarily unloaded at the effect's first run,
  with historical defects of mistaken popups from stale snapshots. Failure means only "result unknown" and must not disturb users on that basis;
  in fault scenarios, real new users at worst see it on the next startup (the same cost as timeout semantics).
- **Settings no longer participate in fallback judgment**: `settingsLoaded` / `onboardingOccupation` are removed from the trigger hook,
  narrowing hook dependencies to the record service, userId, and deviceMid. Settings-side
  `onboardingOccupation` is still used only for UI release of "existing users enter the main UI without waiting for judgment" (section 6 display
  gating) and recommendation-area content, no longer serving as the factual source for onboarding eligibility.
- **The 3-second release budget is separate from judgment rounds**: judgment reruns triggered by identity changes (userId / record service instance)
  only refresh judgment context without re-granting main-UI blocking time. The deadline is established in the first undecided judgment round and shared across rounds;
  reruns use only remaining budget, and budget exhaustion immediately releases conservatively -- total main-UI waiting does not exceed the first round's
  3-second cap. The budget ends after a judgment result is produced (real result / conservative release / user completes onboarding); once a judgment
  result exists, later rounds' timeout fallback no longer takes effect and must not flip an already-released main UI or in-progress onboarding.
- Known limitation: hosts without a record service (home-only web views, pure render test doubles) never auto-show onboarding
  (a direct result of conservative semantics); that endpoint is a service-assembly gap (the same class as section 5.1's mobile remote workspace missing registration),
  whose fix direction is connecting the same-source record service as desktop, without fallback at the trigger-rule layer; before the gap is fixed, users can still manually open onboarding from settings.
- `save()`: after the existing settings update succeeds, call `appendRecord()`; append failures only warn in logs,
  without blocking the onboarding main flow or erroring to the user.
- Settings fields such as `onboardingOccupation` are still written as before (the recommendation prompt pool still depends on them),
  with semantics becoming "the current user's most recently selected occupation".

## 6.5 Prefill and Direct Exit When Onboarding Reopens

- **Prefill**: manually opened onboarding from settings entries (or shortcuts), and retriggered onboarding, initialize the three pages' options from that userId's
  latest record answers (`getLatestEntry()`). Fields recorded as null for skipped pages prefill
  defaults (occupation developer / preference defaults); record occupations absent from the current list (list evolution) likewise fall to
  defaults. In coding mode, proactive working memory always prefills off, even if previously manually enabled and saved in settings; in office
  mode, prefill from the latest answers, defaulting on when unanswered. When prefill data arrives asynchronously late, do not overwrite user choices if the user has already interacted.
- **Recompleting onboarding**: this onboarding's choices are written as new configuration to settings and record, overwriting preferences previously saved on settings pages
  or in the last onboarding. A user reopening onboarding in coding mode and saving directly also turns previously manually enabled
  proactive working memory off; this is expected behavior.
- **Direct exit**: the onboarding page's top-right X button and ESC both exit -- without saving or changing settings, writing a
  `dismissed` eligibility decision so later startups no longer auto-trigger. Manually opened onboarding from settings can still close back to the original UI at any time;
  identities with existing answers add no new decision when closing manually opened onboarding.

## 7. Settings Backfill (Restoring Preferences on Account Switch)

Settings are not per-user, so after A answers, B triggering onboarding would overwrite settings with B's answers. Therefore, when login-state changes
(or startup) judge "onboarding not needed", call `syncSettingsFromRecord()` to backfill the current userId's
**latest** record answer into settings' `onboardingOccupation / proactiveSuggestionsEnabled /
memoryEnabled`, switching recommendation-area content accordingly. Conventions:

- Backfill timing (CR-03 revision): **only after runtime userId changes** (account switch/login); mount first runs (including startup
  OAuth asynchronous recovery causing null->id) perform only trigger judgment without writeback -- otherwise manually disabled recommendation/memory switches
  would be revived by the record at every startup.
- Manual changes write back to the record (CR-03 revision): recommendation-area close buttons and settings-page suggestion/memory switches, while updating settings,
  call `updateRecordPreferences()` to write back the current user's entry (failures only warn without blocking), so the record always
  equals "that user's latest preferences" and backfill therefore overwrites no manual changes.
- Fields recorded as null for skipped pages backfill conservative defaults (occupation `other`, preferences off), consistent with onboarding skips writing settings.
- Record occupations are non-enum strings (occupation lists evolve); before backfill, narrow through `appSettingsOccupationEnum`,
  with unknown values falling to `other`.
- When the current user has no record, do not change settings; synchronization failures only warn in logs.

## 7. Upload Reservation (to implement after the server interface is determined)

Public behavior telemetry for onboarding exposure and completion is covered separately in the [User Onboarding Telemetry Spec](monitoring/onboarding-telemetry.md).
That event uploads a choice snapshot at completion (including checkbox state when page three is skipped), which is not equivalent to local record upload,
nor changes this record's skip-field null rules or uploadState. Telemetry modes use work/code,
while local interfaceMode continues using office/coding; identity fields reuse public telemetry's user_id/device_mid.

- Payload = entries in the file with `uploadState === "pending"` + deviceMid; `decisions` are not uploaded;
- After successful upload, set corresponding entries to `uploaded`;
- Trigger timing is TBD (startup catch-up reporting / post-login reporting).
