# Workspace Hook Manual Trust Mechanism Specifications (Performance)Settings-centered)

> ** 2026-08-13 Simplified revision of lasting trust:** latest product syntax [`workspace-hook-trust-persistent-only.md`](./workspace-hook-trust-persistent-only.md). Workspace Hook only retains the article-by-article duration of the precise declaration. The normative chapters of this document have been reduced by the current schema; Invalid authorized status machine is no longer entered as an enforceable NLCode.

> **Interactive model (2026-08 current facts):** Untrusted Hook, turn without manual clearance when sending prompt; Sending Hook `HookRunBlocked` and skips, and shows a hint at the bottom of the chat. Users who enter the Hooks settings can only create a lasting trust article by article; I've been skipping SessionStart without running. I'll see you in detail. [`workspace-hook-trust-soft-gate.md`](./workspace-hook-trust-soft-gate.md).

| Fields                | Value                                                                                                                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status                | Implemented; Current Interactive As persistent-only + soft-gate, static and automated checks are completed, and the real Desktop manual acceptance is performed by the product.                                  |
| Date                  | 2026-08-07                                                                                                                                                                                                       |
| Scope of application  | PixCode CLI Runtime, PixCode Protocol v4, Desktop/Web UI, Remote Workspace, Headless CLI                                                                                                                         |
| Main object           | workspace/project Level `pixcode.json` and `.pixcode/config.json` Hooks                                                                                                                                          |
| Security baseline     | Default refusal, explicit authorization, declaration of change invalid, tactical rejection priority                                                                                                              |
| Association Documents | `docs/security/deep-link-project-trust-boundary.md`;`docs/web-remote-control/web-remote-control-architecture.md`;`docs/web-remote-control/task-realtime-sync.md`;`docs/web-remote-control-task-command-queue.md` |
| Interactive programme | `set up → hook → workspace` Internal audit completed; Trust Dialog without working pages                                                                                                                         |
| Interactive Demo      | `docs/specs/workspace-hook-trust-demo.html`(History prototype, by persistent-only Specifications replaced)                                                                                                       |
| Manual acceptance     | `docs/testing/workspace-hook-trust-manual-acceptance.md`; fixture by `scripts/create-workspace-hook-trust-uat-fixture.mjs` Generate                                                                              |

## Summary

This section summarizes current achievements; Interact and Status to [`workspace-hook-trust-persistent-only.md`](./workspace-hook-trust-persistent-only.md) and [`workspace-hook-trust-soft-gate.md`](./workspace-hook-trust-soft-gate.md) Yes. This only describes the current lasting Trust with soft-gate The contract, without retaining the normative details of the old interactive model.

Security baseline, quarantine, Trust domain, Runte mission, Desktop/Mobile Review, Remote route, CLI/Headless, rollout and telemetry are finished and by persistent-only and soft-gate Conducive to:

- workspace/project Hook Declaration from Runte Discovery to imprescriptible snapshot, cannot enter an implementable path without admission;
- Desktop is here. `set up → hook → workspace` Show Hook configuration; Untrusted rows provide only long-term "trust" article by article and display effective running switches as closed and non-operational; Trusted that the rows do not display additional Trust status badges;
- No Capable Host, old client, staple promotion, snapshot mismatch, Trust store failed and configuration failed
- Desktop continuous and Web/Mobile Replayable share of Runtme review program; Response binding task/run/remoteSession/runtime Epoch, sensitive orders only. ACK query, not automatically replay;
- Headless provides an example status/review/grant/revoke With pretrust diagnostics; Trusted rollout Gate, dissensitized telemetry, security/distant control/user documentation and old diagnostic migration was completed by Phaase 6.

This specification introduces a normal Hook-enabled state **Workspace Hook Trust Mission**, explicitly adopted**Settings-centered** Interactive:

1. Hook was found in the project configuration, but not converted to an enforceable callback;
2. Unchangeable for current item Hook declaration `HookBundleSnapshot`;
3. Calculates for a bookle `bundleDigest`, and calculates for each Hook declaration `hookDeclarationDigest`;
4. Last `workspace identity + hook declaration digest` (a) Be a key to the mandate and support an article-by-article review;
5. \_Other Organiser `set up → hook → workspace` Active trust; If any real project Hook destination entry finds an unverified statement, Runtime ** does not stop turning or forced jump settings page** -- pending hook directly past the current round ()`HookRunBlocked`), turn immediately executes that there is a resident tip at the bottom of the chat (N-Hook pending + to verify/ ignore) and the user clicks to open the Hooks settings (for more details, see the house arrest page);
6. Set interface to provide only lasting for each untrusted declaration `Trust`, trust and configuration switches remain active;
7. Closes the interface or client attachment temporarily without security decisions; A hint Dismiss is just a local hide, not a drop; Sending admission can be restored by continuous event or replayable snapshot. Trusted roller disks affect only the follow-up of natural Hook events, and the already skipping SessionStart ** does not run back**, effective as early as the next real SessionStart;
8. The Hook declaration changes only the affected declaration digest; snapshot/bundle Still used to ensure that review is consistent with evaluation;
9. no interactive environment default failed, must be visible CLI Command pre-established accuracy Trust;
10. Enterprise/hosting strategy deny takes precedence over any user authorization;
11. (a) The valid running switch without a trusted declaration is closed and unoperable, and the original workspace configuration cannot be rewrited by the display or trusting action; When trust succeeds, press the truth. `configuredEnabled` (b) Restoring switches;
12. Designtop use `desktop-continuous`, cell phone used `web-remote-replayable`; The two are connected to one another. Host/Runtime, the audit orders are valid against owner/stale-run Submitted by route.

This design authorizes ** the current Hook statement displayed on the settings page**. If the statement identifies the direct entry script, then authorize the current content of the script to be bound at the same time (§12.9), D24). The authorization does not cover entry scripts reloading codes, nor does it cover scripts cited in statements that cannot be identified.

---

## Background and current situation

### 2.1 Current security repairs

`apps/pixcode-cli/packages/adapters/src/config/project-config.adapter.ts` Hooks:

1. `loadProjectConfigFile()` I'm detecting it. `result.config.hooks` .................................................................... candidate/snapshot side-channel:

```text
config_project_hooks_pending_trust
Project hooks are pending workspace trust and remain blocked
```

2. `normalizeProjectConfig()` Still returned from executeable `RuntimeConfigPatch` ♪ I'll tear the whole thing away ♪ `hooks` Fields; Candidate will not be configured for mergers or configured runner consumption.

The act repaired the following attack chain:

```text
External deep link / untrusted directory
  -> Open attacker-controlled workspace
  -> Automatically discover project configurations
  -> SessionStart Hook executes shell/process in startup or resume path
```

Therefore, the new Trust mechanism cannot only add switches to the renderer page, nor can it only add switches to one or the other `turn.ts` Call point ad hoc. The secure border must be located at ** Project Hook, from the configuration statement, before the executable Runtime and cover all Hook access**.

### 2.2 The setting page does not match the Runtime syntax

Settlings Service is the same as Runtme Adapter discovery/canonical Hook snapshot, real projects, source policy and `editable`. Runtime's executable Patch still strips the project from Hook, so the current UI displays the "configured but unacceptable" status, not the enforceable status.

The new model must clearly distinguish between:

```text
configuredEnabled Hook configuration is enabled or not
trustState Whether the current statement passes Trust admission
effectiveRunnable Whether execution is actually allowed in this context
```

We can't use one more. `enabled` It also means "configuration enabled" and "security allowed for execution".

### 2.3 Configuration found not to be a single file model

In Git worktree, project configuration from the current directory to worktree root found:

```text
<dir>/pixcode.json
<dir>/.pixcode/config.json
```

and merge in order root to cwd; Visible `projectConfigPath`(currently mainly tested and few tectonic links) added after discovery files, is forward compatible and does not act as the V1 UI main path.

** The current behaviour in the non-Git directory is different:** `getProjectConfigDirectories()` Eventually, only back. `cwd`, does not add the Father's Directory to the discovery range. Snapshot Builder must repeat this behaviour and cannot self-fulfill another set of rules that "do not Git scans also to father's directory".

So, discovery snapshot can't just represent one. `.pixcode/config.json` The file, too, cannot only have the rash final UI display text. Complete bookle must cover the real discovery range, source, relative order and consolidation results; Trust-by-Trust declaration data must also include the Hook source, event, matcher, location and all known operative syntaxes.

### 2.4 Draft prewarm is different from the real time of execution

V4 Composer creates session early, but does not execute Hook.

`SessionStart` There are at least two real paths to implementation:

- `turn.ts` Call `runSessionStartHooks("startup", ...)`;
- `resume.ts` Call `runSessionStartHooks("resume", ...)`.

`runSessionStartHooks()` The matcher source type is reserved. `clear` and `compact`. While there are no separate call points at this time, future additions must automatically inherit an admission and must not be sidelined.

This specification does not automatically open the validation interface at the draft prewarm stage. Users can proactively review the settings in advance; Runtme must complete the appointment before allowing the match to be made when any real entry point for Dispatch workspace Hook is available source/event . The item Hook runs.

---

## Terminology

### 3.1 Workspace Hook / Project Hook

Source from workspace project configuration discovery `pixcode.json`,`.pixcode/config.json` Or visible. `projectConfigPath` The Hook.

This paper is commonly known as **Workspace Hook**; The code source list is recommended for use `project`, to keep with existing `ConfigScope.Project` Unanimously.

### 3.2 Hook Bundle

A standardized collection of all statements related to the execution of Project Hook that a workspace found in this configuration.

### 3.3 HookBundleSnapshot

Creates a non-variable memory snapshot before an admission. The user sees a summary, canonical digest and actual execution must come from the same snapshot.

### 3.3.1 Hook Declaration Digest

♪ On a single bar ♪ `CanonicalWorkspaceHookEntry` , which is calculated after the executive semantics have been applied. Lasting Trust and article by article return with the content boundary of the digest.

If the statement identifies the direct entry script (§12.9), the relative path and content state of the script also enters the digest. The declaration remains unchanged and changes only the content of the script, and the article must also lapse.

`bundleDigest` It still exists, but it's used to mark this full snapshot, test. review/execute Inconsistent and aggregate diagnostics, no longer being the only lasting Trust particle size for V1.

### 3.4 Workspace Identity

Trust's workspace dimension identity:

- Local workspace: using existing protocol/service levels `workspacePath` / `workspaceKey`;
- Remote workspace: Keep `workspaceIdentity` , the host namespace, the path to execute directory `workspacePath`; (b) Remoteness never falls into local naming spaces and does not enter the managed worktree inheritance;
- No identity can be allowed only with the nudity path on a remote machine;
- Trust services should be used as opaque string, not as self-speculation or re-assembling by Trust services.

**Trust education with workspaceKey Separation (2026-11-03, D23: ** Trust record key is called Trust education, shared result `resolveWorkspaceHookTrustIdentity` Calculating. Remote identity keeps host namespace, path to execution directory; Local use of executing directories, local and rigorously verified PixCode The managed worktree is classified as the corresponding path in the source repository (see `docs/git/worktree.md`). Could not search for or write to Hook Trust with another caller self-reported status. Review binding, common route, security review carrier and remote control still press `workspaceKey` Match.

### 3.5 Trust Life Cycle

Workspace Hook's mandate only comes from user-owned A precise and persistent record in Trust store. `sessionId`,`taskId`, `runId`,`reviewFlowId` and `interactionId` Only to bind an audit order to a current credible Runtime snapshot, which does not extend the Trust field. It's only up to whether or not an authorization is established. `workspace identity + hook declaration digest` Precise records and current policy/snapshot gate.

No additional authorization may be created or inherited from the company, resume, fork, new task and subagent; They can only re-use the lasting record of the current declassification under the same workspace environment. Regord for managed worktree to use the source repository, is the combination of Trust education (D23 As a result, not a new mandate: record collects and digest remains the same, worktree states that once it changes, it returns to pending by article. Runtime has to be rebuilt from Trust store Bootstream and failed before reading finished.

### 3.6 Trust Record

Lasting records in a user domain secure storage, indicating a certain `workspace identity + hook declaration digest` Could not close temporary folder:%s The current product creates an exact record from line Hook each time.

### 3.7 Admission

Project Hook executes security determinations before entering Runtme. Admission is different from the normal tool permission, Hook 's enabled state.

---

## 4. Goals

1. Allows the user to explicitly authorize the workspace current Hook statement, rather than permanently block all items Hook.
2. Default to keep fail closed, unauthorised item Hook is not allowed to enter an enforceable path.
3. Deep link, common folder open, recent workspace, remote workspace using the same admission border.
4. Do not bother users while browsing only workspaces or webserver default prewarm.
5. The user can continue to use the task without creating Trust, skip the workspace Hook.
6. Item Hook automatically requests a re-authorization after the change in the statement.
7. UI Existing `set up → hook → workspace` , which provides an article-by-article Trust and expresses untrusted state of trust by lock-down valid switches.
8. Headless/automation There are defined, auditable and non-hierarchical acts.
9. Trust data are not included in the project warehouse to avoid self-declaration of the project as credible.
10. Keeps the existing semantics of the behaviour and execution order of ourer Hook, plugin Hook, international Hook.
11. Supports visible revoke and follow-up project Hook execution to stop getting access in time.
12. Create a scalable strategic interface to allow future additions to the manual deny/allow policy.

---

## 5. Non-goals

1. Do not validate the complete supply chain. Only direct entry scripts that can be identified are bound (§12.9). Entry scripts reload documents, interpreter, binary, relying package and network resources are not included.
2. No new OS Sandbox for Hook; Hook still uses the existing Hook expert capability.
3. Do not merge Hook Trust into normal tools
4. No change workspace MCP It's an established confidence strategy.
5. Do not change item subagent profile `permissionMode` Safe borders.
6. V1 does not provide "permanent trust in all Hook changes that will follow in the workspace".
7. V1 does not provide permission for "permanent release of the entire Hook event" in crude particle size; Trust targets the actual Hook statement.
8. V1 does not create a lasting Trust silently through environmental variables.
9. V1 does not write trust token, signature or allowlist in workspace configuration files.
10. Revoke is not responsible for terminating an external Hook process that has been initiated; The process was eliminated as a follow-up independent capacity.
11. No generic Shell syntax is parsed to recognize script entry. Statements that cannot be identified remain at the declaration level Trust, without new approvals or blocking (D24).

---

## 6. Threat models and safety principles

### 6.1 scenes requiring defence

- The assailant opens a directory containing malicious Hook by decoying users;
- After the clone warehouse, the first message triggers. `SessionStart` Hook;
- Re-use the old Trust after the item is modified for Hook configuration;
- Trust then states that it will not change, that it will replace only the working area script that Hook calls directly, and that it will implement the new code by borrowing the old Trust;
- Remote workspace wrongly reuses Trust from another host simply because it has the same path;
- renderer/UI It's been bypassed. CLI or the protocol calls directly to create Runtme;
- drazt prewarm triggers authorization or execution in the absence of a clear user intent;
- Show a configuration when you are back on the list and reread another configuration when you are back on the list;
- The business strategy explicitly prohibits the project Hook, but local users Trust cover it.

### 6.2 Principles of security

1. **Default deny**: No explicit assignment resulting in non-implementation of project Hook.
2. **Runtime-enforced**: Determination took place before the enforceable assembly formed in Runtme, without relying on UI self-regulation.
3. **Content-bound**: Enduring Trust bound to the current single book development column; bundle digest for snapshot consistency.
4. **Identity-bound**: Trust bound to workspace education.
5. **Policy-first**: managed deny higher than user Trust.
6. **Snapshot connection**: new, digest, execution using the same non-modifiable snapshot.
7. **No repository self-trust**: Project elements cannot be written or declared as trust.
8. **Explicit assessment**: no interactive environment only subject to pre-authorization orders that are visible, auditable.
9. ** Graceful refusal**: Rejecting Hook does not mean refusing to use a workspace.
10. **Honest Wording**: UI must state that the authorization was a Hook statement, and that there was no guarantee that the content of the call script would remain unchanged.

---

## 7. End-user decision tree

```mermaid
flowchart TD
    A["Discover workspace/project configuration"] --> B{"Do project Hook candidates exist?"}
    B -- "No" --> N["No Trust required; continue Runtime"]
    B -- "Yes" --> C["Freeze HookBundleSnapshot Bn"]
    C --> D["Resolve real enabled gates, calculate bundle/declaration digests"]
    D --> E{"Managed policy mode?"}
    E -- "deny" --> P["blocked_policy"]
    E -- "Allow evaluation" --> F["Query persistent Trust"]
    F --> G{"Are all enabled Hooks to be dispatched admitted?"}
    G -- "Yes" --> R["Activate admitted Hook in the same snapshot"]
    G -- "No" --> H{"Has the real dispatch entry been reached?"}
    H -- "No: draft/discovery" --> W["pending_trust; do not open automatically"]
    H -- "Yes" --> Q["Generate HookRunBlocked; skip pending Hook; turn to continue"]
    Q --> K["Projection pendingCount; session prompts can be entered into Hooks settings on demand"]
    K --> L{"Does the user click Trust one by one?"}
    L -- "Yes" --> J["Create/reuse immutable review generation, or go without session pretrust RPC"]
    J --> M["Recheck identity + bundle + declaration, write persistent record"]
    L -- "No/Close/Disconnect/Timeout" --> V["Do not write Trust; pending admission remains"]
    L -- "Modify editable toggle" --> U["Atomic write configuration; generation n superseded"]
    U --> C2["Rediscover, build Bn+1 and generation n+1"]
    C2 --> F
    M --> G
    R --> Z["Execute with user/plugin/internal Hook in order of provenance"]
    P --> Z
    Q --> Z
```

### 7.1 Dismiss, Disconnection and Termination

Trust decision:

- Closes or leaves the settings page;
- desktop renderer reload;
- Mobile Web page refreshing or temporarily disconnecting;
- Same Runtme still alive gap/reannounce.

I don't write about these events. Trust, no general. `cancel`, printing assignment to remain valid and from Runtime projection/snapshot Restore.

Only the following terminations of the current review:

- Users submit an ongoing trust for precise selection statements;
- configured toggle status successfully submitted, old generation was `superseded` And replace it with a new generation;
- `WORKSPACE_HOOK_REVIEW_TIMEOUT_MS` expires, only immuteable request expires without writing any user decision;
- session expressly cancelled/deleted;
- Runtime/Host Process terminated. (b) Process ends without falsification of user decisions; Follow-up. Resume must be renewed. discovery/evaluate, and create new interactionId.

### 7.2 Atom replacement for Toggle under audit

Auditing toggle does not modify old immutable snapshot. Yeah. `editable=true` Current Workspace `.pixcode/config.json`:

```text
acquire workspace review mutation lock
  -> validate proposed config in memory
  -> atomic write temp + fsync/close + rename
  -> rebuild discovery snapshot Bn+1
  -> mark generation n superseded
  -> atomically install generation n+1
  -> re-evaluate persistent Trust
  -> preserve renderer presentation state
```

Binding:

- Old interactionId late return return `workspace_hooks_review_superseded`, must not write;
- Disable new snapshot with the decalation not allowed from the old availabled snapshot;
- Allowable and then enters a new release without trust;
- If writing or rebuilding failed, current task failed, old generation not to continue, UI display configuration writing/ parsing error;
- `bundleDigest` Continues to include configured dates, without UI toggle weakening snapshot intensity.

### 7.3 No semantics for Hook

Unable to create an empty view low or meaningless Trust Record. Sets the page to display the normal empty state.

## 8. Adoption of product and architecture decisions

### D1. Trust Gravity

** Accepted:** `workspace identity + hook declaration digest`, supports only the article-by-article Trust.

Auxiliary identification: `bundleDigest` Freezing complete snapshots, connecting requests, verifying consistency and enforcement, but not a permanent authorization to allow future changes in the whole of the book.

Rationale:

- The review of Hook allows users to see clearly which command they trust.
- Single Hook changes only require a re-examination of the affected statements to avoid any involvement of Hook being called back as a whole;
- Workspace awareness prevents the sharing of the same commands between different local/remote workspaces Trust;
- (a) Denationalization digest must contain events, matcher, sequence, sequence and all performance-related fields to prevent the reuse of a statement that appears to have the same name but does not have the same semantic meaning;
- (a) Each mutation must bind the precise selection of the visible selection; Current UI submits only the current line at each time.

### D2. Ask for timing and load interface

** Accepted:** Trust Operation Unified takes place `set up → hook → workspace`. Any real workspace Hook dissatch entry finds pending statements, this round only results `HookRunBlocked` And continue to turn; Host does not block turn, does not force the settings. The session hint allows users to enter the same Hooks settings on their own initiative.

It must now cover:

- startup:`turn.ts -> runSessionStartHooks("startup")`;
- resume:`resume.ts -> runSessionStartHooks("resume")`;
- Every single dispatch of the other Hook events;
- Future access. `clear` / `compact` SessionStart source.

Recommended to sink the sessionStart admission to shared `runSessionStartHooks(source, ...)` Pre-paths, not just `turn.ts` Patch, avoid structurally. resume/Future source bypasses.

Trust Dialog does not use a task chat page.

Rationale:

- Trust is the long-term safe state of the workspace Hook and the same context as the Hook source, configuration, start-up, and undo;
- Opens a workspace or draft prewarm without automatically navigating to Hooks settings;
- The compulsory border of Runtime is defined as all export entry point, not by a product path;
- Set pages only for the decision-making entrance, and the security clearance is still pending Runtime/Trust Service enforcement.

### D3. User Operations Pool

** Accepted:**

- `Trust`: Trust only the precision of the current line in the current workspace;
- `Enable / Disable`: only modify the condition of configured without creating or deleting the Trust; Effectively running switches when not trusted to show closed and non-operable;
- `Revoke`: the lower level retains the precise revocation capability, but the current Hook list does not show the revocation button;
- Close settings, ignore tips, time overruns or disconnects do not constitute a user decision, nor do they write negative state.

V1 Not provided `Always trust this workspace`, and do not provide a wildcard for the future to add Hook.

Rationale:

- Only interpretable, auditable and standing authority is retained;
- Separated toggle from Trust to avoid "exact unknown code as soon as switch is turned on";
- All actions are mapped to a clear, testable, avoidable state.

### D4. Conduct of the mission after rejection

** Accepted:** Task continues, only project Hook is skipped.

Rationale:

- Hook is usually enhanced and should not hijack the basic availability of workspace;
- Users can view and modify items without executing unknown codes;
- Compatible with the current security baseline of Project Hook ignored but task available.

### D5. Configure Change Semantics

** Accepted:** Rebuild snapshot; After the change, declaration digest doesn't hit the old Trust, unchanged declarations can continue to hit.

Detailed:

- `command`, process `args`, command `async`/`shell`♪ When you're in one ♪ timeout/max-output, events, matcher, source order or semantic order changes: corresponding declaration needs to be re-examined;
- Only `configuredEnabled` Change: Do not delete the lasting Trust; Re-enabled to strike the same number, but effectiveRunnable It's still decided by the community and policy;
- Add Hook: a new development is pending without prejudice to the unchanged Hook Trust;
- Delete Hook: Records can be kept for audit but are no longer presented as active;
- Draft session: invalid and recreate snapshot;
- Active session: to maintain the non-changeable snapshot approved on startup, not to replace the new disk statement with thermal;
- Follow-up Visibility reload/restart: Use a new snapshot and recalculate it article by article.

Rationale:

- Prevent the replacement of orders after approval;
- Reduction of double-checking due to unrelated changes in the bookle;
- I'm not sure I'm going to be able to do that.

### D6. Revoke Semantics

** Accepted:** Supports article-by-article volume of revoke and workspace ranges.

revoke:

- Delete Target `workspace identity + hook declaration digest` Enduring Record;
- Hook implementation immediately blocked.

volume:

- Delete any or all designations under the current workspace environment;
- Do not forcefully kill a started Hook process.

Rationale:

- Aligns with the setting of a page-by-page Hook status and operation;
- (b) To prevent future implementation from meeting user expectations immediately;
- A robust external killing process requires a reliable process, a clean-up contract and beyond this specification.

### D7. Headless / Bot / Automation

** Accepted:** Default failed and provided visible CLI Trust management command.

Rationale:

- Headless does not have a credible interface and does not automatically select Allow;
- Pre-authorization by order is more auditable than environmental variables;
- I can see the digest in a visible way, and then decide whether to trust.

### D8. Remote identity

** Accepted:** Remote Use `workspaceIdentity`, do not use nudity path.

Rationale:

- `/repo` Different remote host/container is not the same subject of trust;
- Existing protocols already provide remote workspace capability and should be reused rather than recreated a set of host keys;
- Local and remote Trust records natural isolation.

Revision (2026-11-13, CR-01: Trust key is `<identity of host part>:<Execution directory>`by `remoteWorkspaceTrustIdentity` Calculating. Paths in caller identity do not participate in the authorization, are inconsistent with or contain `..` This is not the case, either, because it is not the same, or because it is the same directory. Part of the host ' s authenticity remains the responsibility of the connecting layer, and this rule is not verified. The tape. `remote:` Prefixed but unable to resolve the status quotient as a key does not enter the local or managed worktree branch either. A remote target for a session audit command must be equal to this session workspaceKey, and the directory is parsed by this session, and the other remote key is determined to be snapshot mismatch.

### D9. Trust Endurance Location

** Accepted: ** Independent domain secure storage, no workspace, not synchronized with normal settings.

Suggested logical position:

```text
~/.pixcode/security/workspace-hook-trust.json
```

The actual path must pass the existing user data directory/CLI world root result generation, not directly hard-coded in business code `$HOME`.

Rationale:

- Workspace content cannot create itself Trust;
- The synchronisation of ordinary settings to another machine will increase the scope of the authorization;
- Independent schema, document rights, atom writing and migration are easier to audit.

### D10. Enterprise strategy priorities

** Accepted:** `managed deny > user trust > default deny`.

Rationale:

- Management strategies must be able to establish secure organizational boundaries that cannot be covered by local users;
- The user Trust is only effective when the strategy allows the user to make a decision;
- Even if there is a Trust Recod, policy must be shown as blocked, not trusted.

### D11. Last Trust Life Cycle

** Accepted:** Workspace Hook's only authorized fact. user-owned Accurate durability in store; session/task The life cycle does not create or inherit authorization.

- No new categories of authorization are created for the current session, campaign, resume, fork, new task and subagent.
- Runtime Bootstream loads records from Trust store and disables/updates memory with security review;
- The old record no longer authorizes the new declaration after the change;
- The page closes, the session relationship within the process or the session life cycle cannot be extended. Trust;
- Trust store failed before ready or load failed.

### D12. Configured Toggle

** Accepted:** Reservations can be edited toggle; After the toggle was successfully submitted, the old review submission was recreated and snapshot and pending request for post-atom writing configurations.

Adopt `reviewFlowId + generation + interactionId`:

- `reviewFlowId` Indicates the continuous review process as seen by the user;
- Incremental use of each immutable bundle `generation` And new. `interactionId`;
- UI can keep windows, scroll and expand, but the security response is valid only for the current generation;
- Still re-used by declaration digest, configured dates are still available undundle digest.

Do not use "delete from a bookle digest configuredEnabled This is the first time that the project has been implemented, because it will prevent the bookle from accurately indicating the current implementable collection; V1 freezes toggle fully, because the settings page is the main entry for users to understand and modify Hook configurations.

### D13. Desktop / Mobile Multi-Effort Interactive Borders

** Accepted:** Desktop connects to the same cell phone as Web Host/Runtime, all respondable `set up → hook → workspace` Audit of UI; Distinguishing between dictum and retrieving semantics is a credible task.

- Desktop:`clientMode=desktop-continuous`, updates the hints and Settings store;
- Mobile Web:`clientMode=web-remote-replayable` From conversion snapshot/resume Restoring review;
- Sending review is visible to a web-based online client that shares a desk, but does not block the turn;
- Any certified attachment that declares UI capacity to submit a decision;
- ♪ And I'll be back in a minute ♪ owner/lease/stale-run Runtme, workspace education, remote session, task/session Linking information, run, interaction generation, etc.
- Relay with desktop Main only/routing, not holding Trust, snapshot or pending review;
- Multi-end simultaneous release accepts only the first valid submission for the current submission.

Old or unsupported clients can only display compatible tips and cannot answer automatically; Without a Capable client, request waits until safe deadline before blocked.

### D14. Exchange Gate and Security Review

** Accepted:** New host,\*\*workspace-scoped the security view, gate only takes the memory fast path.

- Create random per host process `coordinatorEpoch`;
- Every workspace maintenance monotonous `counter`;
- persistent Trust grant/revoke, policy response increases as it changes;
- Runtime stored recent verification;
- (a) Equal access and release of O(1) when it is contained;
- Revision is different from RAM Trust/policy index reevaluate and ban access to disks, networks or re-enactments in dispatch thermal path;
- Not adopted `HookRunStarted` And background dissatch before creating blocked lifecycle.

### D15. Soft-gate Activation Contracts

> I've been waiting for a review. Sending hook `HookRunBlocked`), turn immediately; View blow by "to verify" in the user's active click reminder `requestWorkspaceHookReview` Command opens as required. ** Current `activate()` The contract:** Waiting only for the Trust store bootstream and memory assessment to be completed; Finds that sending declaration does not create or wait for manual review, this round originates at the enforcement boundary `HookRunBlocked` After skipping. The user can then initiate a review blow by means of a reminder that does not restore or rerun a skipping Hook event.

### D16. Review Mono-modular Single Award Function (Fluction)

The same single-modular set of rules (same flow-based single-teaming); Quantification as a Quantification replay/corrupt (a) Rejection; Cross-flow belongs to the Runtme replacement, requires epoch boundary determination) is unified by a pure sharet function. The current consumer of mirrors is shown only by bootstream program program (incident playback) and renderer review store (binding); prompt-turn observer has been removed from house arrest.

** Accepted:** award and application layer, single award function shared()`workspace-hook-review-monotonicity`), three mirror consumers shared:

```text
Verdict (pure function, single source): input current {reviewFlowId, generation, interactionId}
                          A triple isomorphic to candidate, output:
  no_current -> No current authority, candidate takes over
  same_flow_advance -> same flow higher generation, accepted
  same_flow_replay -> Same flow, same generation and same interactionId, idempotent replay
  same_flow_conflict -> same flow, same generation but different interactionId, violating controller monotonicity
  same_flow_stale -> same flow lower generation, late event
  cross_flow -> Different flows, Runtime replacement; the caller will decide according to its own epoch evidence

Application (reserved by each consumer): projection cross_flow -> drop (waiting for onSessionResumed to be cleared)
                     store cross_flow -> accept (new Runtime authority overwrites old binding)
                     replay/conflict/stale -> ignored by both parties
```

This is a custom contract. supersede/validate semantic) does not force the change to this function; Adds the current function to the mirror consumer. Event order()sequenceNumber Maintained by the program program, the link life cycle of the store is still at the store.

**Exposed path constraint (2026-08-07 revision, 2026-08-10 extension): ** Direct to subpath white list: `@pixcode/shared/workspace-hook-review-monotonicity`(Decides function), `@pixcode/shared/workspace-hook-mutation`(`WorkspaceHookMutationError`/ Atom Write API,2026-08-10 review controller straight chain). Subpath, which must be declared directly by all consumers; `workspace-hook-discovery` Barrel** Prohibited re-export The above module**. GEN: D16 First edition by discovery barrel `export *` Exposure, packages/ui Disktop build chain resolution for re-export Edge failed, but the App could not be opened after restarting; And barrel will form the same API Double exposure path, drifting back tides cannot be found at Import. cli SEA/esbuild Pack side(s)`packages/cli/scripts/build.mjs`) must be accurate for \***\* subpath statements, lias-esbuild by prefix, and missing statements will be generic `@pixcode/shared` Renumber as `src/index.ts/<subpath>`(file used as directory) leads to a pack failure; \_Other Organiser `build.test.mjs` Locked.** Add a new subpath 3-Sync list: package.json Reports / consumer iport / build.mjs Accurate lias.\*\*

**toggle wrongfully bound by attribution (2026-08-10, TR27):** controller.toggle The catch must be pressed. `WorkspaceHookMutationError.code` Passage `snapshot_mismatch` ≠ `config_write_failed`)-mismatch occurs before writing the disk, and writing "failures" induces an invalid re-test and conceals the real reason (or not). UAT (b) Measurement: The configuration of the writing path is non-functional and the user sees all the false reports. Toggle_fair must carry errorMessage Original.

### D17. Hook Configuration Schema Single Source (2026-08-07 Revision: re-export Blocked by double zod instance)

`adapters/config/schema.ts` It's... hooksSchema Copy with `shared/workspace-hook-config.ts` Field-by-field equivalent. Three attempts at contraction were stopped by the reality:

- re-export Shared scheme: two pnpm workspaces parsing** physically different examples of zod** (adaps 4.4.3 / shared 4.3.6, lockfile partition), Shared scheme embedded in this package `PixCodeConfigFileSchema` After grouping, dts quote foreign zod internal type trigger TS2742("not portable");
- Visible `typeof` Note: Named re-export , but the extrapolation type of the combination of PixCodeConfigFileSchema still carries the name reference, noting the infection of the output type cycle ()TS2502/2456);
- Unified zod version (4.4.3): Scroll root required pnpm-lock And all of the shared program scheme depends on zod strict/passthrough Semantics, Minor upgrades have behavioural drift risks and combined costs -** veto, unless product-level decision-making**.

**Accepted (currently landed):** Copy retained, but downgraded to "Staff File Loading Diagnosis Special" - all valid checks go (discovery/trust assembly/settings service entry)`project-config.adapter` It's... `workspaceHooksConfigSchema.parse(hooks)` Retain as **type bridge** (`HooksRuntimeConfigPatch` and `WorkspaceHooksConfig` (a) Two fields, which are prohibited from being changed to a claim; Two guard digest guard (services side) locks in the same configuration. ** Conditions for retrial: Uniform zod instance after deletion of copy re-export.**

### D18. Runtme Admission Authority

** Accepted: ** only depend on current immutable snapshot, durable trust index, managed policy and workspace security review. task/session The life cycle does not create any authorized records, nor does it extend the Trust domain. `InMemoryWorkspaceHookPolicyProvider` Variables API(set/clear The policy + subscribe link) is still the managed policy extension, which does not belong to the user Trust status.

### D19. LastTrust Show Semantic Unity

Settings static snapshot used in conjunction with Runtme review project persistent-only schema. User-enabled state only `pending_trust -> trusted_persistent`; Other blocked/revoked/stale The state is the result of a security assessment, not another user authorization.

** Accepted:** Untrusted rows show only the Article-by-Trust buttons and the lock-out active running switches; After the lasting trust has succeeded the button disappears. UI does not show Trust status Budge or run expected Budge; Settings rows only appear on static snapshot and persistent Trust store.

### D20. Runtime / Settings capability test duties

serviceces side `workspaceHookDigestParity.test.ts` It's actually "Settings Builder Unanimously" verification. hooksService (b) The mirror of the formula assembly) does not cover Runtme; Portume entrance by adapters `tests/workspace-hook-digest-parity.test.ts` ♪ In truth ♪ `createConfig` Product (Runteme Level) Default/user/project/env/cli Compare the Settings assembly formula. Current two bilder constriction (%2)Default/env/cli Layer-to-Class no-op ), any one-side hierarchy or merge semantic changes are red by the adapters side.

### D21. Dismiss doesn't change Trust

Tipsdismiss is just a local hideer, keep `sessionId + bundleDigest`; Close settings, timeout or break-up without writing Trust. Undo only delete precise and persistent records and return to sending assignment. If the product requires a workspace level "no more hint" capability in the future, it should be designed as a visible, avoidable user preference and not expand the Trust status machine or use ambiguity source/event Permission key. The list of organizations continues to be broken by `blocked_policy` Expression.

### D22. Settings shows only proven facts.

`hooksService.readPersistentWorkspaceHookTrustDigests` Read-only user-owned Trust store; This is the design boundary, not the missing running-state query. Settings only determines whether the current declaration has sustained trust based on static snapshot, and cannot be added task/session Enables query and does not show the "will/ won't" cross the policy, configured gate and the trigger for future events.

### D23. Worktree Inheritance Store Trust (2026-11-03)

** Accepted:** local PixCode Managed worktree, after strict verification, has classified Trust education as the corresponding path in the source repository, directly hitting Trust record, which is already in the source repository, without re-checking.

** Parsing rules**`resolveWorkspaceHookTrustIdentity`, the only realization is in `packages/shared`):

```text
Enter { workspacePath, workspaceIdentity? }
  ├─ Legal remote identity → <identity’s host>:<workspacePath>, end here (CR-01)
  ├─ Identity with remote: prefix but cannot be resolved → Return as is, end here (do not enter the local namespace)
  ├─ Other self-reported identities → Ignored, calculated according to the following local rules
  ├─ Not under the managed root directory <root>/<bucket>/<name>/ → Return to workspacePath
  └─ All of the following are true → Return to <source warehouse toplevel>/<relative(worktree root, workspacePath)>
       1 <worktree root>/.git is an ordinary file with the content gitdir: <common>/worktrees/<id>
       2 <common>/worktrees/<id>/gitdir points back to <worktree root>/.git after parsing (reverse link)
       3 <common>/worktrees/<id>/commondir is equal to <common> after parsing
       4 <common>’s parent directory <source repository toplevel> exists, and <source repository toplevel>/.git is <common>
       5 All the above paths are compared according to realpath; Windows normalizes case and separator according to platform rules.
     If any of the above is not true → return to workspacePath (not inherited), only record debug logs
```

- The file reads all the different steps, which are done by the user-injected read-only file port. CLI Comply with the daapter border and do not use it directly in the business module `fs`.
- The verification failed when it was "no inheritance" and returned to worktree's own path as an identity, without creating additional authorization.
- Overwrite Only PixCode Under control of worktree. Self-created linked worktree and symlink still press CFG21 Deal, don't expand Trust.

** Semantic:**

- The source warehouse shares the same group of all its managed worktrees as the record. Grant or cancel Trust in worktree, effective at the same time as the source repository and other worktree. So the audit of the worktree says, "Trust will work on both the source warehouse < Path > and its worktree".
- Settings Audit Entrance (2026-11-18)ZP-20261110-06: Settings line workspace key remains a project, found directory following Runtime. The navigational intent to bring a session from the worktree task point "to verify" cwd; The hook settings page is called below the project range `loadHooks({ workspacePath: cwd, workspaceIdentity: project key })`, gets the same buddle as Runtme, declaration digest with reviewItemId This is why "trust" in the rows goes through the session clearance channel. This note is included in the audit risk alert (§ 16.3) above the list and is shown only when found by worktree and pending approval. The model allows trust only, does not provide configurations, and does not bind automatically the scope of the switch to other projects; Discards cwd when manually switching range or re-entering through the sidebar. For more details. `docs/git/worktree.md` §7.3.
- The rule of denationalization digest remains unchanged. The source path is originally calculated relative to the workspace root directory. `packages/shared/src/workspace-hook-digest.ts` It's... `normalizeRelativeSourcePath`), so the same submitted configuration gets the same digest in the source warehouse and worktree. The unsubmitted Hook changes in the source repository do not appear in worktree, and the two sides are different, and the one in worktree returns to pending.
- Enterprise D10) Also assessed by Trust education.
- A Trust change will lift all the Security Reviews under the Trust education. Runtme side to register. `Trust identity → workspaceKey[]` Map to ensure that changes to the source repository inform the runtime of worktree.
- CLI snapshot builder with `hooksService` The Settings path must call the same caller. D20 The data is used to complete the worktree scene and verify that the same trust environment is obtained on both sides.

** Rationale: ** Profile submitted in worktree co-sourced with source repository. Inverse link verification guarantees that any directory cannot be impersonated as a source warehouse because the assailant must be able to write to the source warehouse `.git` The directory can only do that. If you don't inherit, every new worktree, users recheck the same Hook.

### D24. Trust binding direct entry script content (2026-11-13)

** Background:** Statement `bash .pixcode/hook.sh` When trusted, replace only `.pixcode/hook.sh` The content of the database remains the same, the old Trust continues to release new scripts. ZP-20261110-06).

** Accepted:**

- A statement identifying the direct entry script (see rule §12.9) adding the relative path and content status of the entry to the description data. Next time you change the content, Discovery gets a new digest, the article goes back `stale_digest`, the user is setting the page or CLI Restoring after trust.
- There is no information to verify when the entry script does not exist or cannot read the full content: no trust creation, no distribution (reason) `workspace_hook_script_unavailable`). A file is generated by actual content after it appears and is trusted for the first time by the user. "The order is expected to fail when the script does not exist" does not provide a basis for release.
- Review the same entrance under actual execution cwd before each dispatch. If trusted scripts are deleted, unreadable or change in content, this `HookRunBlocked`, do not create process (§14.6). Neither the replacement nor the deletion of scripts in the session will be executed.
- The statements that cannot be identified remain at the same level of declaration, do not be reviewed, do not block and do not add a new step-by-step approval. This is known limit, written in § 12.8 and in the user document.
- Runner's the same way of starting. CommandHook still gives it to shell, processHook still works on argv. The identification results are used only for digest and review and are not rewritten for implementation.
- Only the entrance position will be bound. Other parameters (logs, status, data files) are not read or entered into the data. Hook does not invalidate Trust by writing its own data file.
- Existing declarations that recognize the portal change once after the upgrade. Statements that cannot be identified are not affected.

** Not adopted:**

| Programme                                                          | Rationale                                                                                                                                                                              |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stop Lasting Access when Access Unidentifiable                     | is equal to adding a new, sequential approval or block for the existing Hook, exceeding the work order requirement (re-authorization); It will force the analysis of the Shell syntax. |
| Runner to start with the identified script.                        | Changes in the semantics and compatibility of the execution have resulted in multiple rotations of interpreter parameters, variable development and path syntax                        |
| Recognize all parameters of commands like paths                    | Logs, status, etc. are wrongly bound, Trust is self-neutralized after Hook writes the file                                                                                             |
| Hash whole `.pixcode/` Contents                                    | The change in documents that is not related also requires a renewed trust. Scripts outside the directory are still not covered                                                         |
| Only tied at the beginning of the session, dispatch without review | Session `git pull` or Agent After rewriting scripts, Hook executes new codes                                                                                                           |

** Remaining risk: ** The statement that the entrance cannot be identified, the document that the entry script reloads, the document outside the working area and the window between the opening of the document after the review has been completed to the sub-process are not within the scope of assurance. The audit board continued to display only statements and the terminology remained § 12.8.

---

## 9. Non-adoption of programme and decision-making rationale

| Decision point             | Not adopted                                                                           | Reasons not accepted                                                                                                                                         | Conditions for subsequent re-examination                                                      |
| -------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Trust Gravity              | Permanent Trust in the Whole Workspace                                                | Hook automatically acquires executive authority, and the scope of authority increases with the project content.                                              | There is a signature strategy, a controlled warehouse identification or a publisher strategy. |
| Trust Gravity              | Press only digest, cross workspace trust                                              | The same declaration can be made differently workspace/remote Reused, project identity borders missing                                                       | Existence of global publisher signature and trustworthiness                                   |
| Trust Gravity              | Press full bookle only all-or-nothing Trust                                           | Any unrelated Hook change will invalidate all Trust; Unable to support article-by-article review and review                                                  | The product needs to be re-defined and very simple. bundle-only Model                         |
| Trust Gravity              | Press the whole Hook event to release                                                 | There may be a number of different orders under the same event, which are too broad.                                                                         | Controlled events policy and forbidden arbitrary orders                                       |
| Interactive Positions      | Task Chat Independent Trust Dialog                                                    | Separated from Hook configuration, source, toggle, revoke; Create a second management portal that does not conform to the existing setup design              | Task Pages must support special Hosts that cannot be accessed                                 |
| Interactive Positions      | Separate RunteInspector/ Decision Process Page                                        | Information density and visual changes are too large to fit the current set-up product style                                                                 | As an internal debugging tool only, not as a user interface                                   |
| Ask Time                   | Open workspace                                                                        | The browsing directory is disturbed and does not necessarily create a task or execute Hook                                                                   | The product requires a uniform code trust before entering the workspace                       |
| Ask Time                   | Automatically open audit for Draft prewarm                                            | Prewarm is performance optimized and should not produce visible user safety side effects                                                                     | Prewarm redefined as a visible user action                                                    |
| Ask Time                   | Ask before every Hook execution                                                       | HF interference, change the Hook time order, difficult to process non-interactive event                                                                      | Introduce high-risk Hook classification and there is a sequential recognition of demand.      |
| User Options               | `Always trust this workspace`                                                         | Ignore future statements, risk statements are dishonest                                                                                                      | Include explicit warning, repository signature or manual policy                               |
| Refusals                   | Stop the entire session creating/ first turn                                          | Hook is not a workspace base function; The user is forced to perform unknown code to use items                                                               | Hook is defined as a hard-dependent project start with a secure alternative process           |
| Refusals                   | Silence as nothing, Hook                                                              | It's hard for users to understand why the automation of the project is not running                                                                           | Use only for clearly compatible models and retain visible diagnostics                         |
| Configure Change           | Active session Heating new Hook                                                       | New orders are not approved. They're easy to produce. review/execute Inconsistencies                                                                         | New snapshot readmission before visible heat load is allowed                                  |
| Revoke                     | Delete records only, without prejudice to active Runtme follow-up events              | Hook continues to get admission after user click revoke                                                                                                      | None                                                                                          |
| Revoke                     | Force kill all started Hook processes                                                 | Lack of unified and secure process attribution and clearance guarantees                                                                                      | Hook expert has reliable process-group cancellation                                           |
| Headless                   | Automatically release temporary without trust                                         | It'll be a route around the cross-safe border.                                                                                                               | Only closed environment controlled by managed policy                                          |
| Headless                   | Permanent trust of environment variables                                              | Easy to be expanded silently by parent processes or CI templates, weak audit                                                                                 | Protected short-term signatures token                                                         |
| Remote                     | Press Only Remote Path                                                                | The same path of different hosts or consainer will conflict                                                                                                  | Never recommend; At least. host/workspace identity                                            |
| Enduring                   | Writing `.pixcode/config.json`                                                        | The warehouse can submit self-confidence.                                                                                                                    | Never advise.                                                                                 |
| Enduring                   | Repeat normal settings store and sync                                                 | The authorization could spread to unaudited machines, security records mixed with preferences.                                                               | Equipment binding, encryption and cross-equipment authorized design                           |
| Digest                     | Hash command string only                                                              | Ignore execute semantics such as events, matcher, titeeout, source, sequence                                                                                 | None                                                                                          |
| Digest                     | Hash original bytes for the entire configuration file                                 | Unrelated format or non-Hook settings change to repeat queries, multiple file merge is unclear                                                               | The product wants any byte change to be reviewed.                                             |
| Digest                     | Hash Hook Quoted Script-dependent Closed                                              | (a) Reliance on closed bags is incomplete and can create a false sense of security; Only direct access scripts that can be identified are bound (D24,§12.9)  | Limited Implementation Model or Verifiable Dependency Map                                     |
| Interactive infrastructure | Reuse normal tool permission type                                                     | Trust Different life-cycles, permanence and abstract structures that can easily confuse the concept of security                                              | Reusable broker/queue, but do not reuse the type of field event                               |
| Auditing toggle            | Delete qualified dates from bookless data                                             | Butdle does not mean real implementable collection, weakened review/execute identity                                                                         | Only when the bookle stop snapshot education                                                  |
| Auditing toggle            | Freezing all toggle during the entire pending period                                  | Enable simple but blocking user direct correction of configuration at the audit portal                                                                       | If supersede/rebuild Unable to land safely on V1                                              |
| Multi-end Interactive      | The end of the cell phone is always read-only and can only be decided on the desktop. | With existing blocking permission/elicitation Multiple-end owner route is inconsistent and does not meet the moving-level UI constraint                      | The product explicitly prohibits moving end to make durable security decisions.               |
| Multi-end Interactive      | Create a separate cell phone Agent Runtime/Host                                       | Destruction shared-host Border with workspace education                                                                                                      | Update remote control structure and complete independent security review                      |
| Digest Version             | Execute semantics Minor Change continues to hit old Trust                             | old record only digest, usually cannot prove the default value of the new field as compared to the old authorized value                                      | Validate migration program and old canonical data                                             |
| Policy Priority            | Trust Overwrite Managed Danny                                                         | Disruption of organizational strategic authority                                                                                                             | Never advise.                                                                                 |
| Prompt transport           | Leave review decision line only                                                       | The formation of hidden priority sides is still not guaranteed. readState/subscribe/createSession The route is complete, complicated and difficult to prove. | Protocol formally provides an orderly control light                                           |
| Prompt transport           | Replace all normal protocol requests with simultaneous                                | Destroy existing command FIFO, session date, thorium etc. and projection                                                                                     | Complete full protocol and symmetrical re-engineering and authentication                      |
| Runtime admission          | Will `activate()/review` was replaced by fire-and-forget                              | Background Hook Dispatch may cross the unfinished admission and destroy it directly. fail-closed execution gate                                              | Never advise.                                                                                 |
| Crash recovery             | Runtime Restarting silently                                                           | Could duplicate user input or wrongly inherit old decision in a new epoch; Current tedger has no hold status restored                                        | Add durable help state, low reconstruction ACK reconciliation                                 |
| Client lifecycle           | Only rely on `client.onClose` Cleanup                                                 | request-timeout Recycle can pre-dispose protocol statement, and service still caches old quotes and next command is reported directly. `client is disposed`  | Transport close with manager lifecycle proven to be strict                                    |

---

## 10. Trust status model

### 10.1 Independence dimensions

Contractors, service levels and renderers are exposed to the following seven forms in a uniform way for each workspace Hook: \_Other Organiser `pending_trust -> trusted_persistent` One path:

```ts
interface WorkspaceHookEffectiveState {
  reviewItemId: string;
  sourceRootEnabled: boolean;
  declarationEnabled: boolean;
  runtimeHooksEnabled: boolean;
  configuredEnabled: boolean;
  editable: boolean;
  trustState:
    | "not_applicable"
    | "pending_trust"
    | "trusted_persistent"
    | "blocked_untrusted"
    | "blocked_policy"
    | "revoked"
    | "stale_digest";
  admissionClass: "not_applicable" | "admitted" | "pending" | "blocked";
  effectiveRunnable: boolean;
  workspaceIdentity?: string;
  bundleDigest?: string;
  hookDeclarationDigest?: string;
  sourcePaths: string[];
  reasonCode?: string;
}
```

`configuredEnabled` Must be Runtme. discovery/config merger/configured Runner's same authority:

```text
sourceRootEnabled     = source hooks.enabled !== false
declarationEnabled    = hook.enabled !== false
runtimeHooksEnabled   = merged hooks.enabled === true
configuredEnabled = declaration Whether to enter callback construction according to the above real semantics
```

Settings is currently used `hooksConfig?.enabled ?? false` With Runtume `enabled !== false` The semantics are not consistent, and V1 must eliminate the two tracks: Trust/UI Show me how to read Runtme every evaluation; `hooksService` Only assume controlled status and control rows, no longer self-defined security status.

### 10.2 State, Admission and Reason Map

| trustState           | admissionClass   | effectiveRunnable                | reasonCode                           |
| -------------------- | ---------------- | -------------------------------- | ------------------------------------ |
| `not_applicable`     | `not_applicable` | false                            | `workspace_hooks_not_applicable`     |
| `pending_trust`      | `pending`        | false                            | `workspace_hooks_pending_trust`      |
| `trusted_persistent` | `admitted`       | Press configured/policy/snapshot | `workspace_hooks_trusted_persistent` |
| `blocked_untrusted`  | `blocked`        | false                            | `workspace_hooks_blocked_untrusted`  |
| `blocked_policy`     | `blocked`        | false                            | `workspace_hooks_blocked_by_policy`  |
| `revoked`            | `pending`        | false                            | `workspace_hooks_revoked`            |
| `stale_digest`       | `pending`        | false                            | `workspace_hook_declaration_changed` |

`revoked` and `stale_digest` It is a user-readable diagnostic state, not a third enforceable authorization. Coordinator must classify them as undecided; Follow-up display review available `pending_trust`.

Transient renderer/mobile Disconnect, close settings, tips and review timeout do not create a new Trust state. `blocked_untrusted` Organisation Runtime/Host Capability is not available fail-closed The results of the assessment, not the user selection; Review timeout allows only immutable rest to expire, and still maintains an appointment.

### 10.3 `effectiveRunnable` Calculator

```text
effectiveRunnable =
  configuredEnabled
  AND admissionClass == admitted
  AND current policy permits this grant class
  AND declaration belongs to current immutable snapshot and evaluated admitted set
  AND workspace security revision has been validated
```

For the ancestral catalogue, `pixcode.json` Visible projectConfigPath Or other settings service can't be safely written back. `editable=false`.`.agents/settings.json`,`.claude/settings.json` Wait until companyrows maintains disabled/read-only, but does not enter Runtime Trust snapshot.

### 10.4 Status Conversion

```mermaid
stateDiagram-v2
    [*] --> pending_trust: project declaration discovered
    pending_trust --> pending_trust: dismiss / transient reconnect
    pending_trust --> pending_trust: toggle supersedes and rebuilds generation
    pending_trust --> pending_trust: review timeout / close / disconnect
    pending_trust --> blocked_policy: managed deny
    pending_trust --> trusted_persistent: Trust
    pending_trust --> blocked_untrusted: unsupported host / headless
    trusted_persistent --> stale_digest: declaration semantics changed
    trusted_persistent --> revoked: revoke
    stale_digest --> pending_trust: review current declaration
    revoked --> pending_trust: explicit review / next dispatch
    blocked_untrusted --> trusted_persistent: explicit CLI trust
    blocked_policy --> pending_trust: policy removed, next evaluation
```

## 11. Data models

### 11.1 HookBundleSnapshot

Suggests a new pure data structure that does not contain variable patterns:

```ts
interface WorkspaceHookBundleSnapshot {
  schemaVersion: 1;
  workspaceIdentity: string;
  discoveredAt: string;
  sourceFiles: Array<{
    canonicalPath: string;
    baseDir: string;
    discoveryOrder: number;
    configFileKind: "pixcode.json" | ".pixcode/config.json" | "explicit";
    explicitProjectConfig: boolean;
    editable: boolean;
    hooksRoot: {
      enabled?: boolean;
      timeoutMs?: number;
      maxOutputBytes?: number;
    };
  }>;
  hooks: CanonicalWorkspaceHookEntry[];
  digestAlgorithm: "sha256";
  bundleDigest: string;
}
```

`discoveredAt` It's for diagnostics only, not for any digest. `.agents/settings.json` and `.claude/settings.json` Wait till the settings compatibilityrows don't get into that snapshot.

### 11.2 CanonicalWorkspaceHookEntry

Fields must be exported from the current real Hook Schema and Runner parsing functions, and cannot be assumed `cwd`,`env` Or alone. `process` Executable fields:

```ts
interface CanonicalWorkspaceHookEntry {
  reviewItemId: string; // opaque ID used only within the current snapshot/request
  event: HookEventName;
  matcherIndex: number;
  hookIndex: number;
  sourceFileIndex: number;
  sourceRelativePath: string;
  matcher: string | null;

  type: "command" | "process";
  command: string; // Both types use command
  args?: string[]; // process only
  async?: boolean; // command only
  shell?: true | string; // command only

  // Use the same normalization result as configured-runner instead of saving timeout/timeoutMs permission semantics at the same time.
  resolvedTimeoutMs: number;
  resolvedMaxOutputBytes: number;

  // Presentation-only, does not enter declaration digest.
  statusMessage?: string;

  // Recognized direct entry script (§12.9); default if not recognized. Enter declaration digest.
  scriptEntry?: {
    path: string; // POSIX path relative to cwd execution
    state: { kind: "file"; sha256: string } | { kind: "missing" } | { kind: "unverifiable" };
  };

  sourceRootEnabled: boolean;
  declarationEnabled: boolean;
  runtimeHooksEnabled: boolean;
  configuredEnabled: boolean;
  editable: boolean;

  declarationDigestAlgorithm: "sha256";
  hookDeclarationDigest: string;
}
```

Field source constraints:

- `process` Type of executable from `command`, argument from `args`; does not exist `process?: string`;
- Hook Schema, not at the moment. `cwd` and `env`; Execute cwd by runner workspace/input Provides, not delete fields;
- I'm sorry, but it's not like I'm going to be able to do this. `timeout`(sec) with `timeoutMs`(ms) must be reused `resolveHookTimeoutMs()` Semantics to be `resolvedTimeoutMs`;
- source root `timeoutMs` is the default input for a single Hook timeout;
- source/merged root `maxOutputBytes` Valid value after resolution enters `resolvedMaxOutputBytes`;
- I'm sorry, but it's not like I'm going to be able to do this. `async` and `shell` is an executive semantic, which must enter a canonical form;
- `statusMessage` (a) Impact only, without changing the order execution, and explicitly excluded from the declaration digest;
- Schema's. `.passthrough()` Unknown extension field as round-trip Compatibility, V1 explicitly denied access; Runtime may not consume any unknown extension fields unless it is first added to the supported schema, lifts the top schema conversion and increases the test.

`reviewItemId` Renderer cannot be interpreted as a power key; Runtime must map it back through the waiting immutable rest.

### 11.3 Enduring Trust Record

```ts
interface WorkspaceHookTrustStoreFile {
  schemaVersion: 1;
  records: WorkspaceHookTrustRecord[];
}

interface WorkspaceHookTrustRecord {
  workspaceIdentity: string;
  hookDeclarationDigest: string;
  digestAlgorithm: "sha256";
  decision: "trusted";
  grantedAt: string;
  lastUsedAt?: string;
  bundleDigestAtGrant?: string; // Only diagnosis, does not participate in permission matching
  eventAtGrant: string;
  displayCommandAtGrant: string;
  sourcePathAtGrant: string;
  sourceDiscoveryOrderAtGrant?: number;
  matcherAtGrant?: string | null;
  matcherIndexAtGrant?: number;
  hookIndexAtGrant?: number;
  appVersionAtGrant?: string;
}
```

Binding:

- Workspace All Hook users Trust write to this file; No extra task/session Temporary grant;
- Currently UI only submit the exact selection; Bottom of the batch of store API It is also important to preserve the atomity;
- (a) Create files using user private permissions;
- Update use fsync/close + atomic name, or reuse existing atoms JSON store;
- failed;
- event/command/source/order/matcher Slot for diagnostics and precise identification only `stale_digest`, not acting with permission to be key; The old version is missing, the slot metadata is more likely to be shown `pending_trust` Don't blur it. source/event Match the attribution for making errors shale;
- This must be done in a manner that provides a framework. GC/compaction Strategies, at least to remove old records that have been unused for long periods and that are no longer present at this time; GC cannot delete the current or newly created current records.

### 11.4 Security Review and host stage carriers

```ts
interface WorkspaceHookSecurityRevision {
  coordinatorEpoch: string;
  counter: number;
}

interface WorkspaceHookWorkspaceSecurityState {
  workspaceIdentity: string;
  revision: WorkspaceHookSecurityRevision;
}
```

The state is credible. Runtime/Coordinator Boundary. Trust store grant/revoke, policy review and snapshot failure will increase the visit; Dispatch date can be used to disable memory. Revision is not an authorized record, it cannot be provided by a workspace, nor can it be a substitute for an accurate Trust store query.

### 11.5 Review Flow / Generation

```ts
interface WorkspaceHookReviewFlowState {
  reviewFlowId: string;
  generation: number;
  interactionId: string;
  sessionId: string;
  workspaceIdentity: string;
  bundleDigest: string;
  state: "pending" | "resolved" | "superseded" | "cancelled" | "timed_out";
  supersededByInteractionId?: string;
  createdAt: number;
  deadlineAt: number;
}
```

The same settings presentation can keep open across the source, but any Trust decision must bind the current `interactionId + generation`. Old generation cannot write back Trust store.

## 12. Canonical Digest Rules

### 12.1 2nd floor Digest

V1 uses two layers:

1. `hookDeclarationDigest`: Enduring Trust and article by article content boundary;
2. `bundleDigest`: the entire immutable snapshot identity, used for pending requests, represse verification, TOCTOU And diagnosis.

### 12.2 Hook Declaration Digest input

Each article must contain:

1. digest schema version;
2. I'm sorry, but I'm sorry, but I'm sorry, but I'm sorry.
3. source file discovery order;
4. Hook event;
5. Watcher and matcherIndex;
6. hookIndex;
7. Hook type;
8. `command`;
9. Order of process `args`;
10. I'm sorry, but it's not like I'm going to be able to do this. `async`;
11. I'm sorry, but it's not like I'm going to be able to do this. `shell`(`undefined`,`true`, the specific shell string has to be distinguished;
12. Reuse `resolveHookTimeoutMs()` Got it. `resolvedTimeoutMs`;
13. Real runner used `resolvedMaxOutputBytes`;
14. Any future performance field that has been consumed by Runteme;
15. Add when you recognize the direct entry script `scriptEntry` the path and content status of §12.9. Unrecognised, digest is the same as bytes before revision.

Clearly does not exist on the current Hook development scheme, not to write to canonical models:

- `cwd`;
- `env`;
- `process` Executable fields (process type also used) `command`).

`configuredEnabled` And its original dates** do not enter declaration data**. Detonation is configuration, not content; When the user disables and restarts the exact same declaration, it is not necessary to repeat Trust solely because of switch changes.

Semanticization requires:

```text
{ timeout: 30 }
{ timeoutMs: 30000 }
```

Where the other fields are the same and the result output is the same, the same data must be generated.

### 12.3 Bundle Digest input

`bundleDigest` Include:

- digest schema version;
- source file collection, file kind and discovery/merger order;
- Every source's hooks root `enabled`,`timeoutMs`,`maxOutputBytes` Original values;
- Orderd. `{hookDeclarationDigest, sourceRootEnabled, declarationEnabled, runtimeHooksEnabled, configuredEnabled}` Lists;
- Visible `projectConfigPath` Distinguished from automatic discovery sources.

And so... enable/disable, add, delete, source defaults or sequence changes will create a new booklet snapshot effect, but will not automatically delete the unchanged déclaration lasting trust.

### 12.4 Explanatory exclusions

Declaration data does not contain:

- `statusMessage`;
- `.passthrough()` (a) The unknown extension field is retained;
- § 12.9 Content of documents outside the scope: documents to which non-entry parameters are directed, documents to which entry scripts are reloaded, documents to which unidentifiable entry statements refer, binary and relying packages.

Any unknown extension field must, before being consumed for the first time by Runtime:

1. Get to the official Hook schema/contracts;
2. Defines the canonical rules;
3. Raised the top schema version;
4. Add an exhaustive test for "field changes lead to a retrial ".

Bundle/declaration None of the digest contains:

- `discoveredAt`;
- UI locale/theme;
- JSON Blank, key original organization and formatting;
- user/plugin/internal Hook;
- Trust status;
- Hook execution result or log.

### 12.5 Canonical serialization

Recommended process:

```text
parse and validate project config files with current schema
  -> preserve source hooks root settings and provenance
  -> resolve real discovery/merge order
  -> normalize command fields, defaults, timeout and output limits with shared runner helpers
  -> preserve matcher/hook order
  -> canonicalize supported execution fields for one Hook
  -> SHA-256 => hookDeclarationDigest
  -> build ordered snapshot descriptor including configured gates
  -> SHA-256 => bundleDigest
```

You can't rely directly on normal. `JSON.stringify()` The occasional key order of unstandardized objects cannot be copied in a different set of runners timeout/default Logical.

### 12.6 Source Path Rule

- And now, once you're done, you're gonna have to go back to your place, and then you're gonna have to go back to your place.
- Local path using the standard form of workspace environment resolution;
- Remote path must correspond `workspaceIdentity` (a) Interpretation in naming spaces;
- Symlinklias do not automatically inherit the other path of Trust unless the existing resolver is clearly grouped into the same idity; Administered worktree is the only case that has been explicitly consolidated (see box 2). D23);
- Windows path Case/separators regularize existing platform rules;
- Non-Git directory contains only cwd discovery and does not include father ' s directory statement accidentally in snapshot.

### 12.7 Digest Version

Any modifications that change the semantics of canonical must be raised. The old Trust defaults after the version changes and shows the need for re-checking on the settings page.

Exceptions: The new digest input is added only when there is a value, the payload is the same as the old version by bytes when default, and the old Trust does not cover what it says. This does not raise the schema version: the statement entered is naturally changed, the old Trust is no longer hit; No statement entered remains the same. `onError: "deny"` and `scriptEntry`(D24 This rule applies.

### 12.8 Significant Constraints

The statement identifying the direct entrance has been bound by the entry script (§12.9), such as:

```json
{
  "type": "command",
  "command": "./scripts/session-start.sh"
}
```

Medium `./scripts/session-start.sh` The content changes will change the data. The following changes will not change:

- Declarations that cannot be identified (e.g. pipelines, `&&`,`cd` Prefixes, quotation marks, interpreter starter options, `npx`/`npm run` Scripts quoted in packing orders;
- Entry script reloading files (%2)`source`,`import`,`require` (b) The following:
- The non-entry parameters point to the document.

Therefore the UI must continue to use:

```text
Trust / Trust the current Hook statement
```

No expression such as "trust all current Hook Codes" "verified script unchanged" may be used.

### 12.9 Script binding direct entry (D24)

Identifys the document that looks only at the statement itself, does not execute the shell, does not read the documents to which the parameters are directed. The results are optional. `scriptEntry`.

** Entry recognition:**

| Type of declaration                          | Access.                                                                                                                                                                           |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `process`                                    | `command` When Script Path `command`(Windows must have an extension); `command` It's a supported interpreter and `args[0]` When Script Path `args[0]`                             |
| `command`(`shell` default or default `true`) | ** Only macOS / Linux**. Command by ASCII The first token is taken when the space is split with the tab; 1 token is a supported interpreter and 2 token is the 2nd on script path |
| `command`(Customized) `shell` String)        | Not recognized                                                                                                                                                                    |

- Supported interpreter matches by name, without path: `sh`,`bash`,`zsh`,`node`,`python`,`python3`,`ruby`,`perl`. The first parameter after the interpreter is given `-` Start (start options, `-c`,`-m` Not recognized.
- Command string, except for the following directory variable prefix, if a security character set appears `[A-Za-z0-9_./@+=:,-]` Other Characters (Quote, `$`,`%`,`;`,`|`,`&`,`<`,`>`, inverse quotation marks, brackets, `*`,`?`,`~`,`\`♪ Breaking the line ♪NBSP Wait, wait. ASCII Blank), full unrecognized. Only use the shell default ASCII Spaces are split between tabs and the rest of the blank characters are rejected in token to ensure that the identification results are consistent with the shell's subwords.
- Script path allows to start with a directory variable. Process `${PIXCODE_PROJECT_DIR}/`(Runtume as text as cwd as individual argv); Compand Only Accepts `"$PIXCODE_PROJECT_DIR"/`(extended by shell in quotation marks, cwd with spaces or meta characters will not be removed); Both of them have their own. `CLAUDE_PROJECT_DIR` Write. Unquoted in campaign `$VAR/`, text replacements `${VAR}/` and `"${VAR}"/` Not recognized: the former will be removed by shell in a space, the latter two will be replaced by the command in cwd `"`,`$`, the inverted quote will still be explained by shell. Click on the relative cwd to remove the prefix.
- Direct execution position (No. 1 token or process) `command`) The path must contain `/` or with a prefix to the directory variable; Take a naked name. PATH Find, don't recognize. Script behind the interpreter may be a nud file name, but must have an extension (`bash hook.sh`); An extensionless name may be a sub-command (see also below). `node inspect x.js` Loaded by `x.js` I don't recognize it.
- After removing the directory variable prefix, the script path only accepts `[A-Za-z0-9_./-]`♪ And can't be empty ♪ `/` beginning or including `..` Paragraph. `KEY=val cmd` Prefix, Windows Disk Relative Path `C:x`, NTFS Backup data stream `x:y` The writings are all outside the assembly. Subsequent parameters (e.g. `--log=out.log`) still press the security character set above.
- ** Windows Up `command` The type is not identified at all**, returning to the level of confidence at the declaration level. `cmd.exe` Take it. `/` Find the same name first at cwd when switch `.cmd`/`.bat`, press PATHEXT Completing extension, roll-out `%VAR%` Take it. `,` `=` When separator, the identification results do not ensure consistency with the actually executed document. When content binding is required to be written in process, for example `{ "type": "process", "command": "node", "args": [".pixcode/hook.js"] }`. Windows direct execution path must have an extension, otherwise it will also be pressed PATHEXT Completion. Determining that the platform is a machine actually executed by Hook; Settings in the remote workspace are also calculating at the remote end, with the same side.
- ** Preservation of constraints**: The rules of identification can only be narrow and no new shell syntax can be added to be compatible with more writing. When the result is found to be inconsistent with the actual execution, remove it from the identification (back to the declaration level of confidence) rather than from the supplementary rule.
- No statement identified. `scriptEntry`, as in original declaration level Trust (D24).

**Content status: ** Path by `cwd + "/" + path` Opens, does not wordincorporate, so that the resolution is consistent with the sub-process when opening the file (symbol link following by the syntax of the operating system).

| Status         | Conditions                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------ |
| `file`         | General documents, fluent reading completed; Records sha256                                                        |
| `missing`      | `ENOENT` / `ENOTDIR`                                                                                               |
| `unverifiable` | Contents FIFO Waiting for non-ordinary files, reading error, exceeding single files 16 MiB, or over-reading budget |

- Just... `file` The state can create trust and dispatch. `missing` and `unverifiable` The entry is called ** The entry is not available**:
  - Admission fixed to blocked, given `workspace_hook_script_unavailable`, does not enter the pending trust count, even if there is a match record; Trust store report the cause of damage by store `workspace_hooks_blocked_untrusted`), store priority;
  - Sets the page to lock the line switch to close without showing the Trust button to indicate that the entry script does not exist or cannot be read (5 languages);
  - Review response, Settings pretrust and `pixcode hooks trust` Rejects the entire command when the selected entry is not available, without Trust store; `--all-current` As long as you include entries that are not available at the entry point, you reject them as a whole and list them.
- `missing` and `unverifiable` Still go to digest (state type only, no error details) to ensure their digest with any `file` The status is different.
- Next time a file appears or is readable, it is generated by actual content `file` Status and new digest, the article becomes pending, trusted for the first time by the user.
- Read all the different steps of IO. A 5-second cut-off for all access points in the Discovery phase; Caller no longer waits on expiry, uncompleted entry is recorded as `unverifiable`, the late result is ignored and the late open file handle is routinely closed (stat/open It does not respond to cancellation in itself, and sending a cancellation signal is not enough to end the waiting period). A maximum of 8 accesses read at the same time, avoiding a large number of Hooks opening too many files at once (see also page). EMFILE).`handle.stat()` This uncancellable hang-up calls will take the handle until the operating system returns, and the number is subject to the same ceiling.
- Settings(`hooksService`), CLI Runtime(`createConfigWithPluginMigrations`), toggle reconstruction and reconstruction under review `pixcode hooks trust` You must call the same sharet function and calculate it in the workspace root directory `scriptEntry`, guarantee the security D20). Synchronized `createConfig` If you do not read the file, all entries that recognize the entry will be recorded as: `unverifiable` So it's not available at the entrance and it's not going to go back. `scriptEntry` The old digest.
- Administered worktree D23) The middle entrance path relative to the cwd record. When scripts are submitted and the content is identical, the source repository is the same as the worktree.

**dispatch Review:** Yes `scriptEntry` and has passed an admission (so snapshot record must be `file` Hook, recalculating content status under the same rule before actual implementation of cwd (see § 14.6 for process):

- Recalculation result: `file` And ssha256 is the same as the record: continue;
- Result is: `file` But Sha256 is different: block, reason `workspace_hook_declaration_changed`;
- Result is: `missing` or `unverifiable`(Script deleted, unreadable): Blocked, reason `workspace_hook_script_unavailable`.

---

## 13. Prevention TOCTOU With Review General Race

Basic links:

```text
Discovery configuration
  -> Parse/Normalize
  -> Create immutable HookBundleSnapshot Bn
  -> Calculate bundleDigest and declaration digests
  -> Create review generation n
  -> Settings page displays Bn summary
  -> response is mapped back to Bn through interactionId/generation
  -> constructed only admitted callbacks from Bn
```

It is prohibited:

```text
Read A -> Display A -> User approval -> Read B from disk -> Execute B
```

Realization of requirements:

1. snapshot frozen or converted to immutable after creation DTO;
2. Exactable Hook must be born from snapshot;
3. Sending request `workspaceIdentity + bundleDigest + reviewItemId -> hookDeclarationDigest`;
4. Host references only `reviewItemId`, cannot submit or overwhelm the data;
5. Respone verify workspace education, reviewFlowId, generation, interactionId, bundleDigest;
6. I don't know what I'm talking about, but I don't know what I'm talking about.
7. Currently immutable Runtime snapshot is not hotter than normal watcher;
8. Controlled toggle is the only V1 in situ re-entry that must workspace transfer lock and atomization swap;
9. Bn permanently supported after success of toggle migration, current mission can only wait/exercise Bn+1;
10. Multi-window/ multiple-end decision and toggle press the same low lock string, the first valid committee for the current generation wins.

Cannot initialise Evolution's mail component.

- Pre-atomic validation failed: retention n, configuration unchanged;
- Atom wrote it successfully but... discovery/build Failed: creation n tags supported, project Hook fail closed, created configuration-error projection;
- Renderer at swap break line: Runtime still complete or roll back to status, and the client gets authority from snapshot after reconnection;
- Runtime process restarted: old interaction/generation All expired, resume starting with the new Discovery.

## 14. Runtme Mission Structure

### 14.1 Layers

```text
Project Config Discovery
  -> Workspace Hook Candidate Bundle
  -> Snapshot + Declaration/Bundle Digests
  -> WorkspaceHookTrustService.evaluate()
  -> Admission Result
  -> admitted project hooks / blocked project hooks
  -> merge with user/plugin/internal hooks
  -> Hook Runtime
```

### 14.2 Secure borders

`normalizeProjectConfig()` No longer delete item without condition, but cannot simply return it to normal.

Recommended split return value:

```ts
interface ProjectConfigDiscovery {
  //Existing fields
  projectHookCandidates?: WorkspaceHookCandidateBundle;
}
```

Project Hook saves before admission in an independent channel. Normal `configResult.config.hooks` Only those that can be handled according to established rules. user/internal Hook; Or contracts explicitly carry source/admission State, make sure it's not enforceable after merge. The former is recommended because the "candidacy" and "enforceable configuration" categories have stronger boundaries.

### 14.3 Trust Service Port

```ts
interface WorkspaceHookTrustPort {
  evaluate(input: {
    workspaceIdentity: string;
    bundleDigest: string;
    declarations: Array<{
      reviewItemId: string;
      hookDeclarationDigest: string;
      configuredEnabled: boolean;
    }>;
    policy: WorkspaceHookPolicy;
  }): Promise<WorkspaceHookTrustEvaluation>;

  grantPersistent(input: GrantWorkspaceHookDeclarationsPersistentInput): Promise<void>;
  revoke(input: RevokeWorkspaceHookTrustInput): Promise<void>;
  list(input?: ListWorkspaceHookTrustInput): Promise<WorkspaceHookTrustRecord[]>;
}
```

`evaluate()` Must be UI-free field determination and return article by article trust/effective state.`stale_digest` and `revoked` It has to be one. `admissionClass=pending`. Whether to create a pending review request, or navigating UI, is decided by admission coordonator and Host.

### 14.4 Admission Coordinator

Coordinator is responsible for:

1. Received immutable snapshot;
2. Read managed policy;
3. Article by article;
4. Pass. `WorkspaceHookAdmissionUpdated` Incident reported pendingCount; Create a specific immutable review request only at the user's own request;
5. Sending hooks directly past the current round `HookRunBlocked`), turn immediately; Passed when user clicks "Go to Audit" in the hint `requestWorkspaceHookReview` Command to open Hooks settings;
6. Accept only `trust_selected` Trust;
7. Verify response with request snapshot;
8. Atomic records; Close, overtime or disconnect without recording any user security decision;
9. Returns the same snapshot with blocked diagnostics.

Close settings page, renderer reload or channel attachment disconnect without calling decision API; Cordonator maintains request pending until overt decision, timeout, security subsede, session cancel or Runtme is terminated.

### 14.5 Prefix conditions for all ServiceStart entrances

Admission can't just be attached. `turn.ts`. Current shared portal `runSessionStartHooks(source, ...)` Accepted:

```ts
type SessionStartSource = "startup" | "resume" | "fork" | "clear" | "compact";
```

The current actual call points include at least:

```text
turn.ts
  -> ensureContextInitialized
  -> runSessionStartHooks("startup")

resume.ts
  -> restore/append resumed state
  -> runSessionStartHooks("resume" | "fork") // Fork the session to open before the first input with fork

compact-active.ts
  -> runSessionStartHooks("compact") // After each compaction
```

Recommend sinking the project Hook mission guard `runSessionStartHooks()` Inside, and in any matcher/runner Before dispatch:

```text
runSessionStartHooks(source)
  -> ensureWorkspaceHookAdmission(snapshot, source)
  -> resolve admitted/blocked declarations
  -> mark SessionStart decision as consumed for this runtime
  -> dispatch only admitted matching callbacks from the same snapshot
```

This way to add a new one in the future. `clear` / `compact` The call point automatically inherits the date. Prohibit only modification `turn.ts` Or else... `matcher: "resume"` It could be... `resume.ts` Around admission.

If Runtime has constructed Hook execuator at the time of establishment, execute can only receive unenforceable wrapper; No SsessionStart callsback can enter runningner until it is completed.

### 14.6 Other Hook events, Security Review and Async Dispact

After completion of Admission is valid for other events of the same active snapshot, but ** project Hook before each dispatch** still needs to be checked:

- Whether or not declaration belongs to the current immutable snapshot;
- whether configured snapshot gate is allowed;
- Is the current workspace security review consistent with Runtme Cache;
- Could not close temporary folder:%s

Fast path bound:

```text
same coordinatorEpoch + same counter + digest in admittedSet
  -> O(1) allow
revision mismatch
  -> use in-memory trust/policy indexes to re-evaluate
  -> update cache or block
```

Thermal path is forbidden:

- Filesystem reading (except for entry script review below) or Trust store resolution;
- Network requests;
- Restart project-config discovery;
- Recalculation of the whole bookle record;
- Create external processes or background project for blocked Hook.

Entry script review (Preliminary)D24: Only `scriptEntry` Project Hook execution. The review is after the synchronization of the mission. `HookRunStarted` Before:

```text
evaluateDispatch allows
  -> During the cancellation signal and review deadline, recalculate the scriptEntry status according to the actual cwd (§12.9)
       ├─ Cancellation or timeout → HookRunBlocked(workspace_hook_script_unavailable), ignore late results, do not create a process
       ├─ Different contents → HookRunBlocked(workspace_hook_declaration_changed), no process is created
       ├─ Deleted or unreadable → HookRunBlocked(workspace_hook_script_unavailable), no process is created
       └─ Same → execute evaluateDispatch synchronously again (revoke, policy tightening or snapshot failure may occur during the waiting period)
                  ├─ No longer allowed → HookRunBlocked(latest reasonCode)
                  └─ Still allowed → HookRunStarted → executed according to original timeoutMs
```

- There's an independent deadline for review, equal to the Hook `timeoutMs`, without the execution. `timeoutMs`. This is the same time frame as before the revision.
- The review failed (without interruption) by an error on Hook: `PreToolUse` It's configured. `onError: "deny"` The synchronous Hook Interception Tool is called in line with the results of the non-zero exit caused by the absence of pre-rehabilitation scripts; The other Hook only skips this execution. The failure to pass after the review (withdrawn, tightening) does not constitute a mistake.
- Skip untrusted when it is discovered that phase of the entrance is no longer available, without the Hook error process, `onError: "deny"` Not in force. There is no auditable element at the discovery stage, which does not prove that the current statement is the one that was trusted: the warehouse only changed. `onError`, timeout or shell, and remove scripts, turns a trusted average Hook into a guard who refuses to use all tools. The price is that the guard's script was deleted before the session started, and the guard's session was skipped (revision would be denied because the script was wrong); The session is still being deleted and is still dealt with in the previous article. If the act is to be reinstated, the Trust record must record a full summary of the statement without script status.
- Nothing. `scriptEntry` No review by Hook (including user, plugin, international Hook) and no change in behaviour.
- This session is not hot to replace snapshot, which is independently reviewed every time it is dispatch. (a) The review shall be re-adopted after the script has been restored to the trusted content; The next session is based on the current content.

Export date must be located `HookRunStarted` and foreground/background Branch before. Photo from Facebook page of Comand Hook. `async:true` Only generated if no date is passed `HookRunBlocked` With stability.

Revoke/policy Change only intercepts future dispatch. Started async/foreground External processes are not within V1-strike, but their follow-up is still as it is. invocation/run ID shut up.

### 14.7 Mixed-source ordering

user/project/plugin/internal After the Hook merge, the semantics of existing events, matcher and Hook must be preserved. Project candidate has to follow the original config profile, source destination and matcher/hook Provence plugs back into the logical position, and cannot simply apply to the end of the array.

When project Hook was blocked:

- Filter only projects from the execution list;
- user/plugin/internal (a) keep relative order;
- No error changing matcher because project intesty was removed;
- Clear record of status of implementation/ log `skipped_untrusted` or `skipped_policy` Not disguised as disabled.

### 14.8 Soft-gate Turn Boundary

Turn never wait for review. `activate()` Finds a pending statement without creating review low or waiting; Sending hook-by-line `HookRunBlocked` And, turn it as usual. Only when a user clicks "to verify" in a prompt `requestWorkspaceHookReview` Command opens as required.

Activate time series under house arrest:

```text
sendText / createSession(firstInput)
  -> durable input admission
  -> background sendInput starts
  -> activate(): pending → skip (HookRunBlocked)
  -> WorkspaceHookAdmissionUpdated { pendingCount }
  -> snapshot.workspaceHookAdmission projection
  -> TurnStarted committed
  -> command accepted

The user clicks on the prompt bar [Go to review]
  -> requestWorkspaceHookReview command
  -> controller openReviewFlowForNewPendingItems + supervise
  -> Settings/Hooks line-by-line trust
  -> trust placement, revision bump
  -> Only affects subsequent natural Hook events; skipped SessionStart will not be rerun
```

`SessionResumed` epoch border is still clear of old canonical Workspace Hook review; Old generation/interaction, the different flow events cannot be renewed or end the current mitter — these review monotonous rules continue to apply under house arrest.

---

## Protocol and Multi-Etraction Delivery Design

### 15.1 Additional protocol capacity

Re-useable pending/queue/resolve/reject Infrastructure, provided that additional areas of independence and multiple routes are added:

1. `hostCapabilities.workspaceHookReview: boolean`: Host understands review domain, protocol and security resonance route;
2. `clientHello.capabilities.workspaceHookReviewUi: boolean`\_: Can the current attachment present and respond to the Hooks Settings audit;
3. `workspaceHookReview` pending interaction kind;
4. `workspaceHookReviewState` conversation projection/snapshot row;
5. desktop continuous banner/store With mobile replayable snapshot/resume;
6. owner/stale-run response command;
7. reviewFlow/generation/supersede Semantics;
8. `conversationSnapshotSchema` Add an additive field `workspaceHookAdmission`(`pendingCount`,`bundleDigest`,`workspaceIdentity`,`default: null`);
9. New Event `WorkspaceHookAdmissionUpdated`(with `WorkspaceHookReviewRequested/Settled/Superseded` (b) Congenital groups;
10. New Command `requestWorkspaceHookReview`(Send when the user clicks on the "Go to Audit" in the hint, handler opens review low and is supervised by the Supervisor).

`clientMode` and `deliveryProfile` Credible context, not forged by UI decision body.

### 15.2 Host / Client Capability

It is suggested to expand Zod consratts. To Compatibility with Old Deployments Host/Client, V4 fire field uses additive option; All consumers have to interpret missing as being in a position to use a computer. `false`, field cannot be directly dependent on exists:

```ts
const hostCapabilitiesSchema = z.object({
  nativeDialogs: z.boolean(),
  localTerminal: z.boolean(),
  binaryFrames: z.boolean(),
  compression: z.enum(["none", "permessage-deflate"]),
  workspaceHookReview: z.boolean().optional(),
});

const clientHelloSchema = z.object({
  // existing fields
  capabilities: z
    .object({
      workspaceHookReviewUi: z.boolean().optional(),
    })
    .optional(),
});
```

Semantic:

- b) a wire option is only used for protocol compatibility and does not imply default opening; `workspaceHookReview !== true` and `workspaceHookReviewUi !== true` It's not like I'm a bad guy.
- Host domain capacity missing: Runtme immediately failed, without sending unknown method detection;
- Host supported but currently no Capable Attachment: request to keep sending to deadline;
- capable desktop/mobile Adding an attachment, obtains the same request from a substantive program or a replayable snapshot;
- The old client does not display false trusted and cannot submit a generic mission answer.

### 15.3 Review Request / Projection Schema

```ts
interface WorkspaceHookReviewRequest {
  kind: "workspaceHookReview";
  reviewFlowId: string;
  generation: number;
  interactionId: string;
  sessionId: string;
  taskId: string;
  runId: string;
  workspaceIdentity: string;
  workspaceLabel: string;
  remoteSessionId?: string;
  bundleDigest: string;
  createdAt: number;
  deadlineAt: number;
  sourceFiles: Array<{
    path: string;
    displayPath: string;
    editable: boolean;
  }>;
  summary: {
    eventCount: number;
    hookCount: number;
    pendingCount: number;
  };
  items: Array<{
    reviewItemId: string;
    event: string;
    matcher?: string;
    type: "command" | "process";
    displayName: string;
    displayCommand: string;
    sourcePath: string;
    resolvedTimeoutMs: number;
    resolvedMaxOutputBytes: number;
    executionMode: "foreground" | "background";
    configuredEnabled: boolean;
    editable: boolean;
    trustState: WorkspaceHookEffectiveState["trustState"];
  }>;
  warningCode: "workspace_hooks_execute_code";
}

type WorkspaceHookReviewDecision = { action: "trust_selected"; reviewItemIds: string[] };
```

All types must enter. `packages/shared` Zod runtime scheme and synchronized extension projection/delta Independence owner-command answer union.`workspaceHookReview` No reuse or extension for general use `resolveInteraction` answer; Just... `respond_workspace_hook_review` Trust decision.

### 15.4 Separation of Navigation from Decision

Desktop clicks on the hint, sets the Hooks Navigation intent by the Enderer and opens the settings page; This navigation action is not submitted to Trust decision. Close Settings Page without calling registry `resolve()`, do not send generic `cancel`. Mobile replayable from snapshot/delta Restoring sending state, navigation to response after user clicking on the hint `set up → hook → workspace`; relay/main Do not save the navigation or Trust business status.

### 15.5 Auto-resolution Safe isolation and Timeout

I've been waiting for the review. Only expired immutable timeout without creating a Trust or negative user decision.

Hard constraints:

- It's got to be. `workspaceHookReview` No, it's not. `askUserQuestion`/`other` Universal security syntax;
- `autoResolutionEligible=false`;
- AsskUserQuestion 60 s/300s auto-accept;
- Visibility `WORKSPACE_HOOK_REVIEW_TIMEOUT_MS` recommended V1 for 10 minutes;
- Deadline due fixed to `timed_out` settlement; Trust store and pending admission;
- Transient attachment disconnected, renderer reload, mobile replayable Gap without reseting the deadline or triggering the blocked;
- Runtime/Host Process treatment invalidates old request, resume create new request, do not forge decision.

There is only one timeout concept after house arrest on the prompt command path:

| Level                             | Standard value | Duties                                                                                                           |
| --------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------- |
| Prompt request authority watchdog | 25 sec         | Waited `TurnStarted`; Failure to appear fail closed (normal turn semantic, no longer with RevewRequested branch) |
| Workspace Hook review deadline    | 10 min         | (a) An immutable operating snapshot; Closes the source as it matures, without writing permission or refusal      |
| Host protocol request watchdog    | Normal Default | No occupation. RPC; To find real nothing authority/stale Runtime                                                 |

Host timeout may not be interpreted as Trust recognition; Once triggered, only runtime can be recovered, the old interation invalidated and the fail closed. Host timeout covered up by relaxed request deadlock.

### 15.6 Response / Owner Route

From Capable Attachment enters Runtme owner:

```ts
interface RespondWorkspaceHookReviewCommand {
  type: "respond_workspace_hook_review";
  commandRequestId: string;
  workspacePath: string;
  workspaceIdentity: string;
  workspaceKey: string;
  remoteSessionId?: string;
  taskId: string;
  runId: string;
  sessionId: string;
  reviewFlowId: string;
  generation: number;
  interactionId: string;
  decision: WorkspaceHookReviewDecision;
}
```

Requests:

- I can't believe it. `commandRequestId` For use in the company etc./trace, `workspaceKey` Participate in owner positioning, no use `workspaceIdentity` Replace the existing own key;
- `clientMode`/ Delivery profile injected by attachment context, does not accept body self-reporting;
- owner/lease Press workspaceKey + taskId + runId Deny shale run;
- `reviewItemIds` Must be the current subset;
- `reviewItemIds` Must be non-empty, non-duplicable and all currently immutable request;
- Host doesn't return data; Runtme Map from request;
- superseded/expired/cancelled/unknown Generation returns stabilization error without writing record;
- Multiple repeats accept only the first;
- ACK Quey common status, sensitive decision does not automatically replay over runtime epoch.

### 15.7 Toggle Mutation Protocol

Toggle is independent settlings training company, not Trust decision. It has to carry the mandate, and by Host/Service:

1. Verify `editable` And workspace awareness with source file;
2. Atom-writing configuration in workspace report description lock;
3. Trigger snapshot Bn+1;
4. Old input;
5. Publishing new messages;
6. Broadcast to all attachment submissions.

### 15.8 Old Host / Old Clinic

- New Runtme + Host domain capacity false: project Hook blocked;
- New Host + Old desktop/mobile clit: request can be handled by another Capable Attachment, or wait for safety;
- Old Runtime + New Host/UI: follow old hard block, do not show false Trust;
- Unreversed method `-32601` Capability detection.

## 16. Desktop / Web UI

### 16.1 Unique audit portal

Runtme does not automatically navigate to the settings page; The bottom tip of the chat opens the Hooks settings only after the user has made an initiative to click " To verify ".

The user level is harmonized at:

```text
Settings → Hooks → Workspace
```

Do not add an independent Trust Dialog to the task chat page, and do not add permanent UI products such as Runtime Inspector, Decision Flowchart or Event Log.

Set the page to maintain the current visual structure:

- Left Set Navigation Selection "Press";
- Main area reserved "User / Workspace" Tab, search and existing Hook configuration style;
- Permanent tab at bottom of chat (`WorkspaceHookPendingBanner` Shows "N Workspace Hook pending review, this session is not yet active"+ [to verify]+[to ignore], and the user clicks to open the Hooks settings;
- The [to verify] item(s) of the managed worktree task to fix the set page range to the current task, with a session cwd, set the page by cwd to find the declaration (()D23);(a) The conduct of the [de-verification] of the ordinary mission remains unchanged;
- The Hooks list only maintains line-by-line configuration and Trust operations without adding the second set of clearances.

### 16.2 Hooks Line Trust

- Untrusted rows to run the switch effectively on the rightmost side only display outline left `trust` buttons;
- Button Visibility from Static Static Manager Trust Snapshot, does not depend on the existence of a live review low;
- Requesting/repeating for a session before submitting to the line that contains the purpose of the article;
- The session committee binding exists, but Runtime is `workspace_hooks_require_trust_capable_host`, `workspace_hooks_snapshot_mismatch` or `workspace_hooks_bundle_changed` When explicitly rejecting the current Settings booklet, workspace grant supply is moved to workspace level Agent RPC Rediscovery and accurate verification of nonicidal snapshot; No hot substitution of active session snapshot, nor retrogression of other refusals, such as policy, store, timeout;
- None task/session Time passes the workspace level Agent RPC Rediscovery and accurate verification of nonicidal snapshot;
- Disables the ongoing button on the status; Refreshs the list after success and disappears, saves the buttons and displays localization errors when failure;
- Untrusted line's active running switch displays closed and unoperable, but cannot rewrite original `configuredEnabled`;
- Trusted line does not show Trust Budge or cancel entry;
- Desktop reuses the same responsive information architecture and credibility with the cell phone Web Host/Runtime Boundary.

### 16.3 Visual and Information Levels

V1 UI must follow:

- Reuse the existing dark-colour settings of the page surface, border, font, spacing and icon style;
- Risk tips are used as they already exist; Do not use additional colours or check to express confidence;
- The current Settings scope only if there is an undeterred trust with the line Trust button Workspace Hook, show no interactive risk tips on top of the list: "Hooks can run outside of the Sandbox so we ask you to review any recently installed or modified hooks" (in Chinese: "All hooks can run outside the sandbox, therefore, please review all hooks recently installed or modified"). A reminder is only generated by the current HotsService snapshot of the target workspace without adding buttons, clicking events, navigation or auditing; Lasting trust will disappear with the same snapshot, and the search filter will not hide the scope level hint.

  ```text
  target workspace HooksService snapshot
                    |
                    v
  workspaceHook.trustState !== trusted_persistent
                    |
              +-----+------+
              |            |
          review needed   no review
              |            |
       show static notice  hide notice
  ```

- No purple gradients, large process panels, multi-scenario switches that are inconsistent with existing products are introduced;
- Compuired toggle and Trust button are independent; Toggle must... `editable` Whether or not to be operational;
- `.agents/.claude` Compatibilityrows to maintain existing disabled/read-only Semantic, do not enter workspace Trust clearance.

### 16.4 Interactive syntax

soft-gate Down turn immediately, skipping hook; The semantics below describe the effect of the user submitting a lasting Trust in the Hooks line.

- The line is updated immediately after the single Trust; The hint bar is in pendingCount Disappears after down to 0;
- All availabled lines disappear after they have been completed; # Have jumped SessionStart without running; #
- Close window, switch page or channel reconnect without sorting;
- The hint 'ignored 'is only a local renderer `sessionId + bundleDigest`) do not set aside; b. Re-emergence of the bundle reminder after the change;
- capable toggle trigger by controlled attachment `superseded -> rebuild -> generation+1`; UI to keep open and show 'Contribution updated ';
- Disabled development is not enforceable in the new generation; I can't believe it. I can't believe it.
- When the old power review was received, it was shown that "the audit has been updated and cannot be silent and unresponsive";
- Disable the matching on policy mode when managed orny;
- Revoke immediately lifts the security review, affects the subsequent Gate, does not kill the process that has been initiated.

### 16.5 Settings and Real Runtime

Sets the page to read only disk configurations to extrapolate the Runtme admission. Runtime discovery/evaluation It's the authoritative source of results from configured, trust and effective; Static Settings snapshots are only responsible for the existence of an "accurate lasting trust" and the display of buttons/switches, and may not form a second safety semantic:

| Dimensions | Example:                                                                 |
| ---------- | ------------------------------------------------------------------------ |
| Config     | Runtime enabled / Source enabled / Hook enabled / Read-only source       |
| Trust      | Pending persistent Trust / Trusted persistent / Policy denied / Changed  |
| Effective  | For locking switches only, without rendering the "will/ won't run" badge |
| Source     | `pixcode.json`,`.pixcode/config.json`, user, plugin, internal            |

If not at this time task/session, Hooks service can be read-only Agent control plain with the same discovery resource for static snapshot; Press must be re-clicked by Agent Retest the letters, buttons and data, and first share them with the Session Processe; Just... `user_decides` Queueable. `deny` / `allow_trusted_only` Must return separately before any trust store status `workspace_hooks_blocked_by_policy` / `workspace_hooks_policy_requires_pretrust`. Unable to write Trust store directly by UI or service. UI must use the service level to return. `editable` And compound. `configuredEnabled`. All `.pixcode/config.json` mutation use temp+ fsync/close + atomic rename; After writing, the authority was re-established by Runte Discovery snapshot. Compatibilityrows can be displayed in the General Settings list, but not in the number of pending audits.

### 16.6 Status of implementation

Reuse Hook provenance/display Metadata, add project source and Skip reason:

```text
source: project
status: skipped_untrusted | skipped_policy | skipped_revoked | executed | failed | disabled
```

`skipped_untrusted` It must not be shown as ordinary failure or disguised as configured failure.

### 16.7 i18n / Accessibility

- command/path Use equal fonts and replicable text;
- command/args Suspected token, URL Query, header or credential default mask;
- You can't just tell by color. trusted/blocked;
- The initial focus is on the audit title or risk statement, without the Ender default triggering a protracted Trust;
- Escape/Closes only displays without creating Trust disclosure;
- Keyboard, Screen Reader and narrow screens allow full viewing of lists, details and operations.

---

## 17. CLI / Headless

### 17.1 Recommendation for order

```text
pixcode hooks trust status [--workspace <path-or-identity>] [--json]
pixcode hooks trust review [--workspace <path-or-identity>] [--json]
pixcode hooks trust grant --workspace <path-or-identity> --hook-digest <sha256> [--hook-digest <sha256> ...]
pixcode hooks trust grant --workspace <path-or-identity> --all-current --bundle-digest <sha256>
pixcode hooks trust revoke --workspace <path-or-identity> [--hook-digest <sha256>|--all]
```

Final command shape follows existing CLI (a) To provide for the following:

- `review/status` Read-only, and also output bookless and article-by-article data digest/state;
- Exact `grant` You must clearly identify workspace and one or more `--hook-digest`;
- `--all-current` is a headless pretrust command that must bind the current `bundleDigest`, and create precise registries for current situations; It's not news recognition action, and UI does not expose the operation;
- TTY You can show temporary index that stabilizes with the current output and interactive selection; index only as UX user, still bound to the current at the time of submission bundleDigest And verify the description of the data;
- non-TTY Don't blur. `--yes` (b) Trusting an unknown or changed declaration;
- `revoke` Supports accurate data and workspaces for all entries;
- `--json` Output stabilizes the record code for CI.

### 17.2 Headless admission

When no interactive host and decalation failed:

- Project not implemented;
- A project with precise pedestal Trust is available for execution;
- session/turn (b) May continue;
- stderr/structured Diagnostics output workspace messages, bookless digest, pending development digests and creating trust alerts;
- Ordinary missions do not fail because of Hook skinped alone; Future `--require-workspace-hooks` The pattern can fail.

### 17.3 Prohibited sideways

V1 does not support:

```text
PIXCODE_TRUST_WORKSPACE_HOOKS=1
PIXCODE_ALWAYS_ALLOW_PROJECT_HOOKS=1
```

If future introduction is possible, it must be short-term, workspace integration and precision data set, avoidable and auditable capacity, rather than global boolean values.

---

## 18. Remote Workspace With Multi-end Delivery

### 18.1 Identity border with host

1. Trust namespace `workspaceIdentity`;
2. "remote resonese route both carried and verified" `remoteSessionId`;
3. (b) Interpretation only in that information namespace;
4. Trust store is on the side of a trusted user host for executing an admission, which cannot be controlled by remote repository;
5. Same remote path, different character not shared Trust;
6. When it's missing, fine closed, not back naked;
7. relay/main Do not hold Trust, report low or snapshot business status.

### 18.2 Desktop Continuous

```text
CLI Runtime
  -> continuous conversation projection
  -> desktop attachment (desktop-continuous)
  -> pending banner (user opens Hooks Settings)
  -> requestWorkspaceHookReview
  -> respond_workspace_hook_review
  -> owner/stale-run validation
  -> same CLI Runtime
```

Desktop does not spell mobile capable gap/snapshot Resume message. Renderer reload does not destroy Runtme pending request.

### 18.3 Mobile Web Replayable

```text
CLI Runtime owns pending review
  -> conversation snapshot/delta
  -> host owned subscription
  -> mobile attachment (web-remote-replayable)
  -> responsive Hooks Settings review
  -> owner-routed response command
  -> same CLI Runtime
```

Requests:

- Cell phone. `/remote` Only attach already exists Shared Host, does not create independence Agent Runtime/local/remote Host;
- Sending review, deadline, promotion and state can be restored from complete playable snapshot;
- gap/resync Only affect subscription, do not suspend desktop sibling;
- Rebuild Uncleaned user-owned persistent Trust;
- Runtme change epoch, old interaction/command (b) Not automatically replay; Resume discovery/evaluate;
- Sending review is visible to the online page of the same desk, and cannot be ordinary owner-only (a) Content filter swallowing;
- Sensitivity pending-command Only save digest/command status, does not save original authorization to automatically reissue.

### 18.4 Multi-end Combining and Unusable UI

- Disktop Opens the same simultaneously with mobile reviewFlow , shares the same current establishment;
- First pass. owner/stale-run/generation Validation decision wins;
- Other clients received resolved/superseded (b) Projection and closing the old operating state;
- Host supports review domain but remains secure when currently no Capable UI attachment;
- Headless/Host Domain capacity without waiting for UI, fail closed and output CLI Guidance.

## 19. Managed Policy

```ts
type WorkspaceHookPolicy =
  | { mode: "deny"; reason: string; policyRevision: string }
  | { mode: "user_decides"; policyRevision: string }
  | { mode: "allow_trusted_only"; reason?: string; policyRevision: string };
```

### 19.1 Mode Semantic

| mode                 | Use Existing Manager Trust | New/updated | When you miss,                                                                                                                  |
| -------------------- | -------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `deny`               | Yes                        | Yes         | `blocked_policy`                                                                                                                |
| `user_decides`       | Yes.                       | Yes.        | I'm not sure I'm gonna be able to do that, but I'm not sure I'm gonna be able to do that, but I'm not gonna be able to do that. |
| `allow_trusted_only` | Yes.                       | Yes         | `blocked_policy`, reminder to be made by administrator/pre-trial CLI Recording                                                  |

`allow_trusted_only` It's not automatic, Trust, it's not degenerative. `user_decides`.

Article by article:

```text
policy deny
  -> blocked regardless of records
policy allow_trusted_only
  -> matching persistent record only; no new grant
policy user_decides
  -> matching persistent -> pending/default deny
```

### 19.2 Policy Source and Hot Update

V1 Decision-making: Prioritizing the reuse of existing managed-settings /organization policy channel, provided by trusted Host with read-only policy snapshot and review; If the tunnel cannot be satisfied at the stage of achievement Runtime/Remote Title requirement, add a dedicated provider, but workspace files can never become a policy source.

Requests:

- (a) Policy program cannot be covered by a warehouse;
- Read failed or review failed;
- Workspace security renewal;
- Hook has been activated without killing, followed by dispatch reevaluate;
- Trust;
- policy UI state passed continuous/replayable Synchronizes the program.

## 20. Configuration and Session Life cycle

### 20.1 Draft session

- Discovery, snapshot and diagest can be completed in the prewarm phase;
- Trust maintenance `pending_trust`;
- No automatic navigation to user-visible Hooks settings;
- Users can still be actively cleared from the set-up page;
- Do not activate project Hook callback;
- Change in profile caused Draft invalidation/rebuild.

### 20.2 All real dispatch entrances

Admission is not a UI pre-step "only once in the first turn" but a two-storey Runtme secure border:

1. **Activation accreditation**: completed before the first entry of the project project capable of enabling snapshot;
2. **Exchange date**: Checking data, policy and workspace security review before each project Hook Dispatch.

Any entry that triggers the project Hook must pass through these two layers. Current SessionStart at least `startup` and `resume`; Future New `clear`,`compact` When calling the point or other event destination, you must return to the shared board and not copy one easily missed judgement.

### 20.3 Startup

soft-gate Down `activate()` No wait; Pending states to skip directly, turn immediately.

`turn.ts -> runSessionStartHooks("startup")` \_Other Organiser

- Get/validate the current immutable snapshot;
- evaluate admission;
- If there is a sending database,** no more review or waiting** --ping hook-by-line `HookRunBlocked`, turn as usual;
- Pass. `WorkspaceHookAdmissionUpdated` Incident reported pendingCount, snapshot `workspaceHookAdmission` fields, hints appear at the bottom of the chat;
- Activated project Hook from the same snapshot;
- Match through evaluation date `startup` It's... `SessionStart` Hook;
- The skipping SessionStart event immediately ended; The Trust Flow will only affect the follow-up of real events and will not be retraced.

### 20.4 Resume

`resume.ts -> runSessionStartHooks("resume")` Use the same share as startup

- Resume cannot be bypassed `turn.ts` Trust Hook;
- `matcher: "resume"` Project Hook, which matches the resume source, is bound by the date;
- Only hit by the impact + declassification;
- Apply/hosts restart from user-owned Trust store bootstrap; Read finished.

### 20.5 Active session

- used as an activity
- Watcher setting page tags when disk changes are detected `Hook declaration changed`;
- (b) Not automatically heat up new declarations;
- Unchanged declaration paper Trust is unaffected;
- Revoke, Grant set or managed policy update update review; The matching project Hook that has not yet started is re-decided by the Gate;
- has been activated at the front desk or async/background Hook doesn't promise to kill.

### 20.6 Clear / Compact

Current code fact:

- Compact is the in situ operation in the current session and does not create a new session id;
- No independent currently available protocol/runtime Call points;
- `SessionStartSource` The type is reserved. `clear`,`compact`.

So V1 does not create special bypasses for non-existent call chains. Future access counterpart `runSessionStartHooks(source)` \_Other Organiser

- Automatically reuse shared mission guard;
- New or changed digest missed;
- You're on a rule-by-rule basis.

### 20.7 Fork / New Task

- I'm not sure I'm gonna be able to do this.
- The remaining hits are re-entering the audit.

### 20.8 Subagent

- child `AgentRuntime` It is an independent example of the use of its own workspace education to determine each article of the current development data;
- Child may not re-use other evaluation schemes in Runtime when using different workspaces or different data;
- Child cannot create a lasting Trust; Enduring writing can only come from the user Host decision or visible CLI Management command.

### 20.9 Client Reconnect / Runtime Restart

- desktop renderer reload, mobile attachment disconnect/reconnect_Other Organiser \_Other Organiser
- Replayable client restores the current establishment from snapshot, without creating duplicates;
- Runtime/Host Process restart: old interation, creation and coordonator epoch are invalid;
- Process Manager Publishs the current Runtume `unavailable` , Service synchronizes the active program cleanup, Provider Registry status, interaction reference session and session Mode Cache; The next command must be acquired/started with a new Runtme, which cannot be reused; The Registry status here is the current Environment and does not mean that Desktop syncs the Registry to the remote;
- The clean-up must compare; Old Runtme's late close/unavailable Event cannot delete a new client registered with workspace;
- Resume uses new processes to reevalute; If there are still sending regulations, create new reviewFlow/interaction;
- Do not automatically reset the sensitivity of runtime restart to the new epoch.

---

## 21. Scope of change

### 21.1 Config Discovery / Adapters

Main location:

- `apps/pixcode-cli/packages/adapters/src/config/project-config.adapter.ts`
- `apps/pixcode-cli/packages/adapters/src/config/config-factory.ts`
- `apps/pixcode-cli/packages/adapters/src/config/config-merger.ts`
- `apps/pixcode-cli/packages/adapters/src/config/schema.ts`
- `apps/pixcode-cli/packages/adapters/tests/config.test.ts`

Changes:

- Remove the final form of the Project Hooks after resolution;
- Reservations candidate declarations, source path, baseDir, order of discovery and diagnostics;
- Add immutable snapshot, development digest and bookdle digest builder;
- Canonical builder project-by-line map real. `command`, process `args`, command `async`/`shell` It's the same. timeout/max output;
- `.passthrough()` Unknown field does not enter data and Runtime cannot be consumed;
- `configuredEnabled` Separated from the development data, and retained source-root / declaration / merged-runtime Three layers;
- To prevent tedidate from blending into impeccable runtime hooks before commission;
- It's producing a current diagnosis. `loadProjectConfigFile()` path, will `config_project_hooks_ignored` Move As pending/blocked diagnostics;`normalizeProjectConfig()` Continue to isolate only the exclusive Patch.

### 21.2 Contracts / Provenance

Main location:

- `apps/pixcode-cli/packages/contracts/src/hooks/index.ts`
- `apps/pixcode-cli/packages/core/src/hooks/display-metadata.ts`
- Hook lifecycle / product projection contracts

Changes:

- `HookSourceKind` Increase `project`,`HookConfigSource.kind` Synchronize Increase `project`, and modify `buildHookExecutionDescriptor()` The source extrapolation and `clientVisible`;
- Increase `reviewItemId`, declaration digest, bundle digest, workspace identity, trust/admission state, skip reason;
- Increase Settings-centered review request/result schema;
- Extension lifecycle/projection, so that project Hook is visible to the client;
- Reuse Existing `HookRunStarted`,`HookRunCompleted`,`HookRunFailed`,`HookRunBlocked` and untrusted/policy/revoked Create a stable map.

### 21.3 Trust Domain / Persistence

Suggested modules:

```text
apps/pixcode-cli/packages/contracts/src/interfaces/workspace-hook-trust.port.ts
apps/pixcode-cli/packages/adapters/src/security/workspace-hook-trust.adapter.ts
apps/pixcode-cli/packages/core/src/hooks/workspace-hook-admission.ts
```

Changes:

- per-declaration evaluate/grant persistent/revoke/list;
- User Field Atom JSON store;
- Schema version, damage recovery, record migration and boundary GC;
- workspace security revision `{coordinatorEpoch,counter}` With Memory Trust/policy indexes;
- Host Process Level `WorkspaceHookTrustCoordinator`, holds a secret index, policy snapshot and security review;
- Accessed slide 2 selected managed policy policy.

### 21.4 Runtime

Main location:

- `apps/pixcode-cli/packages/core/src/runtime/methods/hooks.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/turn.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/resume.ts`
- `apps/pixcode-cli/packages/core/src/hooks/configured-runner-input.ts`
- `apps/pixcode-cli/packages/core/src/hooks/runner.ts`
- Hook registry/executor/session Runtime Build links

Changes:

- Share `runSessionStartHooks(source, ...)` Pre-route access to activity access, covering startup, resume and future clear/compact;
- `turn.ts` and `resume.ts` No longer bear the sole security border;
- Activated calledbacks from immutable snapshot;
- O(1) security review last path; Revision mismatch with memory only reevalute;
- async/background Runner must be created fire-and-forget Dispatch cannot create Promise, process or backstage life cycles without passing the date;
- Blocked project Hook produces clarity lifecycle/status;
- Active snapshot, partial assignment and reload;
- Started async/background Hook and revoke's no-killer border;
- Trust store Bootstream; turn `AbortSignal` Do not participate in manual review, review low by visible command, deadline and Runtime Lifecycle independently.

### 21.5 Protocol / Bootstrap

Main location:

- `packages/shared/src/pixcode-protocol-v4/transport.ts`
- `packages/shared/src/pixcode-protocol-v4/snapshot.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/interaction-broker.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/interaction-registry.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts`
- `packages/shared/src/pixcode-protocol-v4/command.ts` or actual owner-command schema
- conversation projection/delta/snapshot contracts
- Correspond to protocol contracts/method registry

Changes:

- V4. `hostCapabilities` Increase `workspaceHookReview: boolean`Yes. `clientHello` Increase `capabilities.workspaceHookReviewUi`;
- Increasing independence `workspaceHookReview` pending interaction kind/payload It's not working. permission/userInput/askUserQuestion;
- permanent disable AsskUserQuestion for this kind auto-resolution;
- Visible transmission when calling broker `WORKSPACE_HOOK_REVIEW_TIMEOUT_MS`; Timeout expires only for the current immutable request;
- conversation continuous snapshot/delta Projection with replayable snapshot review/admission (a) Status;
- Renderer local navigation is separated from Trust regulation; Dismiss not calling resolve/cancel;
- workspace/bundle/reviewItem Linkage and response verification;
- Most domain capacity lost when time was lost or safe; Passed by the president. reannounce/snapshot Recovery;
- owner/lease/stale-run I'm not sure if I'm gonna be able to help you, but I'm sure you'll be able to help me. remote/headless (a) The dissemination of results;
- `prompt-turn.ts` Do not observe news events; committed `TurnStarted` Continue to be normal; View low by user-driven `requestWorkspaceHookReview` (a) The order is opened as required;
- `conversationSnapshotSchema` Add an additive field `workspaceHookAdmission`(`default: null`) and new events `WorkspaceHookAdmissionUpdated`.

### 21.6 Services / Desktop Host

Main location:

- `packages/services/src/pixcode-agent/pixcodeAgentService.ts`
- `packages/services/src/hooks/hooksService.ts`
- Desktop main ↔ renderer request/event bridge
- task realtime owner/lease/stale-run route
- mobile replayable attachment / projection bridge
- `packages/ui/src/lib/settingsNavigation.ts`
- tab/settings store navigation integration

Changes:

- Renderer 's prompts are navigated locally through existing settings indents `set up → hook → workspace`;
- Page opening, closing, and tipping are not Trust designation;
- Provide article-by-article trust state;
- Provision `trust_selected`, revoke, toggle and no session workspace trust API;
- Settings synchronizes with the waiting Runtme request;
- Multiwindow requeast to heavy and state broadcast;
- Send back unrecoverable source `editable=false`;
- Settings status uses atom writing and triggers atomization in review status lock supersede/rebuild;
- Alignment `hooks.enabled` Default semantics, delete double interpretations of Settings and Runtme;
- prompt-capable Only listed `TurnStarted`; Prompt does not block pending clearance and continues to use default protocol timeout;
- It's a security monitor for Proces Manager. current-runtime `unavailable` Life cycle, immediate identity-guarded Invalidation service active client and runtime-scoped sync/cache.

### 21.7 UI

Main location:

- `packages/ui/src/store/hooksStore.ts`
- `packages/ui/src/settings/HooksSection.tsx`
- `packages/ui/src/settings/HooksList.tsx`
- `packages/ui/src/settings/useWorkspaceHookInlineTrust.ts`
- `packages/ui/src/v4/composer/useDraftSessionPrewarm.ts`

Changes:

- Trust Dialog;
- Yes. `SessionPane` It's... `conversationBottomDock` Add `WorkspaceHookPendingBanner` Permanent Notebar (%2)`role="status"`, border/bg-surface, main operation [to verify] + secondary operation [neglect], showing conditions `snapshot.workspaceHookAdmission?.pendingCount > 0` I'm sorry, I'm sorry.
- [Audit] = `setPendingSettingsSectionIntent("hooks")` + `openSettingsTab()` + Passage `findWorkspaceHookCommandBinding` Send `requestWorkspaceHookReview` Orders;
- [ignored] = renderer local Dismiss, key `sessionId + bundleDigest`; b. Re-emergence of the bundle reminder after the change;
- Delete `V4InteractionDialogs.tsx` Forced Jumping (`presentedWorkspaceHookReviewInteractions` Set + `setPendingSettingsSectionIntent/openSettingsTab`); Keep stock connect/upsert/clear;
- `chatLoadingVisibility.ts`:`workspaceHookReview` Not anymore. chat-loading blocker;
- `SessionPane` It's... `blockingInteractionId` The extrapolation must be ruled out. `workspaceHookReview`;
- Remove independent settlings report Panel, batch selection and status badge;
- Untrusted rows only show article by article on the left side of a valid running switch `trust`; No session workspace Agent pretrust RPC;
- No trusting switch displays closed and locked, and does not rewrite the original configuration; Trust is restored to real condition after success;
- Ancestors. `pixcode.json` Upstream `.pixcode/config.json` Visible projectConfigPath Wait until the read-only source displays with `Open source config`;
- `.agents/.claude` Compatibilityrows maintain disabled/read-only; and does not enter Trust snapshot;
- draft pending/invalidation I don't know what you're talking about.
- Desktop and the mobile phone Web both have a responsive clearance UI, reusing the existing settings page design tokens to avoid independent visual systems.

### 21.8 CLI

Main location:

- `apps/pixcode-cli/packages/cli/src/*`

Changes:

- status/review/grant/revoke Orders;
- Declaration digest and guarded `--all-current`; It's... CLI No extension of capacity;
- TTY and non-TTY (b) Conduct;
- structured diagnostics/JSON output;
- When no Trust fail-closed skip;
- Show clearly startup/resume Wait, wait, wait.

### 21.9 Docs / Security

Changes:

- Update `docs/security/deep-link-project-trust-boundary.md`,`docs/web-remote-control/web-remote-control-architecture.md`,`docs/web-remote-control/task-realtime-sync.md` With the task code queue;
- User files explain the differences between configured, trust, effective;
- Description of the only UI entry is `set up → hook → workspace`;
- CLI Example;
- Security restrictions, script content do not enter the description of the digest, unknown extension fields are not consumed by Runtme.

---

## 22. Compatibility and migration

### 22.1 Default behaviour

Upon upgrade, the workspace project without TrustRecord is still not executed. Therefore, there is no silent extension of enforcement authority over the current version.

### 22.2 Project Hook diagnostic migration

Phase 1 already `loadProjectConfigFile()` Generates when valid projects are detected `config_project_hooks_pending_trust`, while keeping lidate side-channel;`normalizeProjectConfig()` Still only responsible for stripping hooks out of an exclusive Patch. Follow-up missions continue to be broken down in the former/Trust evaluation by blocked diagnostics without putting security attribution into the normalize phase.

Status of migration and follow-up recommendations:

- This post is part of our special coverage Syria Protests 2011. `config_project_hooks_pending_trust`(Phase 1 enabled);
- Host block: `config_project_hooks_blocked_untrusted`;
- policy block:`config_project_hooks_blocked_policy`;
- The old code can be kept for short periods of time, lias, log/telemetry gradually move.

### 22.3 Trust store first creation and reservation

- No document equals an empty stock;
- No extrapolation from the existing Hooks availabled Trust;
- Trust;
- No project is automatically moved;
- stale/orphaned records may be reserved for short-term audits, provided that there is an established knowledge of the audit GC/compaction, and specific thresholds are solidified before they are achieved.

### 22.4 Old Host / Old CLI

- Most domain capacity extension V4 hello `hostCapabilities.workspaceHookReview`; Clint UI Capability Extension `clientHello.capabilities.workspaceHookReviewUi`;
- New Runtime + Capability false/Missing old Host: project Hook blocked, and output `workspace_hooks_require_trust_capable_host`;
- New Runtime Do not send unknown source method to rely on `-32601` (b) Detection support;
- Old Runtme+New Host: follow old Runtme's hard block, without false trust;
- CLI/Headless If there is no interaction, only pre-established precision Trust, otherwise failed Skip;
- Old mobile/desktop No answer; Same as Runtme can wait for other Capable Attachment or safe time out.

---

## 23. Observability and diagnosis

### 23.1 Reason codes

Authority stability code (must be synchronized with data schema):

```text
workspace_hooks_no_enabled_hooks
workspace_hooks_not_applicable
workspace_hooks_pending_trust
workspace_hooks_trusted_persistent
workspace_hooks_blocked_untrusted
workspace_hooks_blocked_by_policy
workspace_hooks_policy_requires_pretrust
workspace_hook_declaration_changed
workspace_hooks_bundle_changed
workspace_hooks_require_trust_capable_host
workspace_hooks_interaction_timeout
workspace_hooks_trust_store_corrupt
workspace_hooks_snapshot_mismatch
workspace_hooks_review_superseded
workspace_hooks_config_write_failed
workspace_hooks_config_unreadable
workspace_hooks_config_rebuild_failed
workspace_hooks_revoked
workspace_hooks_unknown_execution_field
workspace_hooks_feature_disabled
workspace_hook_script_unavailable
```

### 23.2 Hook lifecycle / Product projection

Executing status reuses existing Hook lifecycle:

```text
HookRunStarted
HookRunCompleted
HookRunFailed
HookRunBlocked
```

Requests:

- The project source must be `display-metadata.ts` / protection `clientVisible` Visibility in the determination;
- `skipped_untrusted`,`skipped_policy`,`skipped_revoked` Map to `HookRunBlocked` + stabilize as a condition code, not disguised `HookRunFailed`;
- state/admission/reason (a) Using the only map of § 10.2;
- Hook, which does not pass async Gate, creates only blocked lifecycle, does not produce started/background-dispatch;
- `hookInvocationId` / `hookRunId` (a) To follow existing linkage models;
- user/plugin/internal The current projection behaviour of Hook remains unchanged.

### 23.3 Log security

- Recorded events, source path, prefix, decision, reason code;
- Default Do Not Complete command/args Or maybe it's token, URL Query, header, and Credential reported to telemetry;
- Enduring Trust Written, Revoke, Policy should audit-friendly Local logs;
- Telemetry does not pass full workspace path unless it is consistent with existing privacy norms.

### 23.4 Metrics

Optional indicators:

- (a) conversion of the security pending - > public trust;
- Number of cases of statation;
- Number of headless blockeds;
- Number of Host unsuppleted;
- Set page departure, interaction timeout and Trust conversion;
- project Hook executed/skipped/failed;
- startup/resume blocked distribution;
- Async Hook was stopped by Gate before the Dispatch;
- review generation superseded/config Number of rebuild cases;
- Disktop continuous and mobile replayable pending restore/decision Distribution;
- stale-run/old-generation Number of rejections.

All indicators must be anonymous/codified fields, without full Hook commands.

---

## 24. Test matrix

### 24.1 Config / Digest / Settings Alignment

| ID    | scene                                                                                                                                                 | Projected                                                                                                                                                                    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CFG01 | command Hook                                                                                                                                          | Generate projects candidate, development digest and bookdregest, excluding books                                                                                             |
| CFG02 | process Hook                                                                                                                                          | `command` For executable, `args` (a) Sequencing into the digest; No Independence `process` Fields                                                                            |
| CFG03 | command `async` Change                                                                                                                                | Change of data                                                                                                                                                               |
| CFG04 | command `shell` Yes. undefined/true/string Change                                                                                                     | Change of data                                                                                                                                                               |
| CFG05 | `{timeout:30}` and `{timeoutMs:30000}`                                                                                                                | Resolver equals data                                                                                                                                                         |
| CFG06 | Effictive timeout changes                                                                                                                             | Change of data                                                                                                                                                               |
| CFG07 | root `timeoutMs` / `maxOutputBytes` Change                                                                                                            | Effective development with bookless results                                                                                                                                  |
| CFG08 | command/matcher/event/source identity/order Change                                                                                                    | Corresponds to the development change                                                                                                                                        |
| CFG09 | Only `statusMessage` Change                                                                                                                           | No change                                                                                                                                                                    |
| CFG10 | `.passthrough()` Unktown Field Change                                                                                                                 | No change; Runtime does not consume the field                                                                                                                                |
| CFG11 | New Runtime consumer field but canonical schema not updated                                                                                           | Failed to release exhaustic test                                                                                                                                             |
| CFG12 | source-root / declaration / merged-runtime Enabled Group                                                                                              | `configuredEnabled` Consistent with Runtime's True Semantic                                                                                                                  |
| CFG13 | Only configured changes                                                                                                                               | No change, but I'm not sure I'm sure I'm gonna be able to do that.                                                                                                           |
| CFG14 | Settings `hooks.enabled` Defaults                                                                                                                     | With Runtme `enabled !== false` The Authority of the People's Republic of China                                                                                              |
| CFG15 | root and cwd multiconfig file                                                                                                                         | sequence, program and digest stable                                                                                                                                          |
| CFG16 | Ancestors. `pixcode.json` / Upstream `.pixcode/config.json`                                                                                           | Access snapshot; Settings row `editable=false`                                                                                                                               |
| CFG17 | `.claude/.agents` compatibility Hook                                                                                                                  | disabled/read-only, do not enter Trust snapshot/pending count                                                                                                                |
| CFG18 | Not Git workspace                                                                                                                                     | Scan cwd only, not in parent directory                                                                                                                                       |
| CFG19 | JSON Blank/key Schedule Change                                                                                                                        | no change                                                                                                                                                                    |
| CFG20 | Invalid schema                                                                                                                                        | Do not create executable snapshot, diagnosed and failed                                                                                                                      |
| CFG21 | symlink/Self-builder worktree                                                                                                                         | Follow identity/source Rules, no extension                                                                                                                                   |
| CFG26 | Worktree, source warehouse has trusted the same submitted statement                                                                                   | Trust capability is classified as a source warehouse and hit directly without re-censorship (D23)                                                                            |
| CFG27 | Missing, pointed to other checkout or escaped via symlink for managed workstream                                                                      | Verification failed. Trust effectiveness returns the worktree path, does not inherit                                                                                         |
| CFG28 | Cancel in Worktree                                                                                                                                    | The source repository also failed with the other worktree, each runtime security review upgrade                                                                              |
| CFG29 | The source repository has unsubmitted Hook changes                                                                                                    | Only one of the worktrees that does not contain the change returns to pending                                                                                                |
| CFG22 | explicit `projectConfigPath`                                                                                                                          | Mark visible sources and enter data                                                                                                                                          |
| CFG23 | Settings atomic write success                                                                                                                         | temp + flush/close +name after watcher only sees complete JSON                                                                                                               |
| CFG24 | Settings atomic write failure                                                                                                                         | (a) The original document is available for resolution; Do not install new review generation                                                                                  |
| CFG25 | Project merged                                                                                                                                        | Press original scope/discovery/matcher Provence Plugin, Not Simple Append                                                                                                    |
| CFG30 | Trusted `bash ./x.sh`,`./x.sh`(command writing only) macOS / Linux) or process `node` + `x.js`, change script content only                            | Change in regulation `stale_digest`; Restoring after trusting (D24)                                                                                                          |
| CFG31 | Change only the data files to which non-entry parameters point                                                                                        | No change, Trist                                                                                                                                                             |
| CFG32 | Pipelines, `&&`,`cd` Prefixes, quotation marks, interpreter starter options, `npx`, custom shell                                                      | (b) Do not identify the entrance; digest is the same byte as before revision, without new block                                                                              |
| CFG33 | Portage `..`, absolute path or nudity name                                                                                                            | Do not recognize the entrance                                                                                                                                                |
| CFG34 | process `${PIXCODE_PROJECT_DIR}/x.sh`, command `"$PIXCODE_PROJECT_DIR"/x.sh`(only) macOS / Linux); Common without quotation marks or `${VAR}` Writing | The first two identify access points, which are handled in relative cwd; The latter is not recognized.                                                                       |
| CFG35 | The entrance doesn't exist.                                                                                                                           | Status `missing`; admission blocked(`workspace_hook_script_unavailable`), not counting; Set page does not show trust; Review/Settings/CLI Authorisation denied, not written. |
| CFG36 | The entrance is the directory, FIFO, mega files, reading errors or timeout                                                                            | Status `unverifiable` Same behavior. CFG35; No blockages                                                                                                                     |
| CFG38 | The entrance was originally non-existent and then created.                                                                                            | Next discovery generates a new digest by actual content, the article becomes pending, first trusted by the user                                                              |
| CFG39 | Trusted entry is deleted or made unreadable                                                                                                           | Next time Discovery is not available, even if old record exists                                                                                                              |
| CFG40 | A common statement on Windows; A non-extensive procise direct execution on Windows; Unextended nudity name after interpreter (`node inspect x.js`)    | Do not recognize access, digest is the same as before revision, declaration level trust                                                                                      |
| CFG37 | Settings, CLI Runtme, Toggle Rebuild, CLI Trust calculates the same statement                                                                         | `scriptEntry` Same with digest (D20 parity)                                                                                                                                  |

### 24.2 Review Generation / Trust Evaluation

| ID   | scene                                                                                 | Projected                                                                                                                                                              |
| ---- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TR01 | Unrecorded, Capable Host                                                              | Create reviewFlow Generation 1, and projecting                                                                                                                         |
| TR02 | Trust                                                                                 | Target writing only Other Lines                                                                                                                                        |
| TR03 | Multiple pending, trusting one of them                                                | Submit Visibility Only `reviewItemIds`; Do not implicitly authorize other lines                                                                                        |
| TR04 | Apply resume after restart                                                            | I'm sorry, I'm sorry. Old input invalid                                                                                                                                |
| TR05 | child Runtime                                                                         | Press your own workspace identity/declaration Bigest re-emergence                                                                                                      |
| TR06 | None task/session Settings trust                                                      | Agent Retest canonical snapshot and drop it by strip; Do Not Create Hidden                                                                                             |
| TR07 | Close Settings or Dismiss                                                             | Do not write user decisions; Maintaining pending and skipping during Dispatch                                                                                          |
| TR08 | Dismiss / desktop reload                                                              | keep pending, not writing                                                                                                                                              |
| TR09 | mobile attachment disconnect/reconnect                                                | (b) Deadline does not reset; Restore the same source from replayable snapshot                                                                                          |
| TR10 | Clear, timeout.                                                                       | Expires of immutable request; Trust and sending assignment                                                                                                             |
| TR11 | toggle disable pending item                                                           | Atom writing; The old generation was supposed; New snapshot not execute                                                                                                |
| TR12 | toggle enable untrusted item                                                          | New generation appearing                                                                                                                                               |
| TR13 | Trust return arrived after toggle                                                     | Back `workspace_hooks_review_superseded`, do not write record                                                                                                          |
| TR14 | Toggle write success, rebuild failure                                                 | project Hook fail closed; Release config rebuild error                                                                                                                 |
| TR15 | Trust with toggle                                                                     | Flowlock serialization; Only the first valid entry of the current source is effective                                                                                  |
| TR16 | A change in the description                                                           | Lines Only `stale_digest/admission=pending`; Other hit                                                                                                                 |
| TR17 | revoke                                                                                | Status `revoked/admission=pending`, do not write negative to the user                                                                                                  |
| TR18 | Workspace effect change, same size                                                    | I don't get it.                                                                                                                                                        |
| TR19 | managed deny + records                                                                | Blocked_policy, all authorized operations                                                                                                                              |
| TR20 | `allow_trusted_only` + existing record                                                | You can run the paper, please.                                                                                                                                         |
| TR21 | `allow_trusted_only` + no record                                                      | blocked_policy; Trust disabled                                                                                                                                         |
| TR22 | Trust store damaged                                                                   | Fail closed, diagnosed, not stopping workspace basic use                                                                                                               |
| TR23 | response session/workspace/generation Do not match                                    | Refuse, not write                                                                                                                                                      |
| TR24 | stale/orphan record GC                                                                | Do Not Delete current/active record; There's a line.                                                                                                                   |
| TR25 | The undundle digest of response is not consistent with the current admission snapshot | `workspace_hooks_snapshot_mismatch`, do not write record replaceSnapshot I'm going to get a new bookle; D5 Watcher front line)                                         |
| TR26 | during review pending policy tightens deny/allow_trusted_only                         | grant overtly rejected `workspace_hooks_blocked_by_policy`, trust_store_corp                                                                                           |
| TR27 | Mutation prevalidation failed (bundle changed/discovery failed) at toggle             | Passage `workspace_hooks_snapshot_mismatch` You can't miss it. `config_write_failed`; telemetry tape errorMessage                                                      |
| TR28 | Active session impotable snapshot cannot verify the current Settings book             | Just right. require-capable-host/snapshot-mismatch/bundle-changed To workspace trust; Agent Revalidate exact status, current session does not heat up new declarations |

### 24.3 Runtime / Security Revision / TOCTOU

| ID   | scene                                                        | Projected                                                                                                                          |
| ---- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| RT01 | startup SessionStart project Hook                            | Do not execute until completion                                                                                                    |
| RT02 | Resume SessionStart, including matcher reume                 | Shared guard; Not Trust Not Execute                                                                                                |
| RT03 | future clear/compact Access Sharing Method                   | Auto Inheritance                                                                                                                   |
| RT04 | Normal disk changes after review                             | performed only already immutable snapshot, without rereading B                                                                     |
| RT05 | Controlled in audit toggle                                   | Only wait/execut new source snapshot                                                                                               |
| RT06 | partial Trust                                                | Only activated project Hook; The rest of them are created by stripping. HookRunBlocked                                             |
| RT07 | project blocked + user/plugin/internal                       | Keep relative order of non-project Hook                                                                                            |
| RT08 | project source descriptor                                    | `HookConfigSource.kind=project`, clientVisible=true                                                                                |
| RT09 | Next                                                         | Change of security view, target `skipped_revoked`                                                                                  |
| RT10 | Change of policy                                             | Change in security change, next date reevalute                                                                                     |
| RT11 | revision fast path                                           | Do not read files/networks, don't edit, don't double; O(1) membership check                                                        |
| RT12 | revision mismatch                                            | Query host memory only Trust/policy index                                                                                          |
| RT13 | Async failed                                                 | Do Not Create Background Promise/Process, generate HookRunBlocked                                                                  |
| RT14 | Async recoke                                                 | The process initiated does not kill; Follow-up, Dispatch blocked                                                                   |
| RT15 | draft prewarm                                                | Do not automatically open the audit, do not run the project Hook                                                                   |
| RT16 | snapshot/request mapping inconsistent                        | Fair closed, no approval A enforcement B                                                                                           |
| RT17 | Child uses different workspace information                   | Unreuse Father Runtme evaluation Cache, re-evaluate                                                                                |
| RT18 | Cordonator process epoch changes                             | All old runtime evaluation cape invalid                                                                                            |
| RT19 | 25 seconds no defined `TurnStarted`                          | Single catch entry timeout/uncertain......... RPC immediate closed (normal turn semantic, no longer with RevewRequested branch)    |
| RT20 | Dispatch encountering pending declaration                    | Send `HookRunBlocked`, turn continue, no review flow                                                                               |
| RT21 | Timeout due                                                  | Expires of immutable request; Sending accreditation and Trust story is the same                                                    |
| RT22 | Current Line Trust Success                                   | Look event only.                                                                                                                   |
| RT23 | Turn, copy.                                                  | Ends the current turn, does not generate any Trust decision                                                                        |
| RT24 | New Generation + Old Settled Late                            | Old input does not end, shorten or extend new generation                                                                           |
| RT25 | Runtime restarts when pending                                | A reminder/review clears, with a new flow that can be taken over from General 1; old input completed normal execution or discarded |
| RT26 | Queued input while pending                                   | Turn right now, quiue item `TurnStarted` Remove normal after a session                                                             |
| RT27 | Cold Resume Send                                             | turn execute immediately, sending hook skipping, hint appears                                                                      |
| RT28 | Timeout competes with late submission                        | A single irreversible watch; First final win, late. commit/timeout Both. no-op                                                     |
| RT29 | Quue autocity timeout / committee is uncertain               | Keep protection; Prohibit releasing, auto-replaying or generating a second program                                                 |
| RT30 | same flow, same generation, different                        | Ignore conflict events and do not replace the current situation                                                                    |
| RT31 | Review notification and programme committee                  | Press canonical `sequenceNumber` (b) Detoxification; Settled/Resumed Requestd Inverted                                             |
| RT32 | Replace trusted Hook entry scripts in sessions               | The next dispatch review is different. `HookRunBlocked(workspace_hook_declaration_changed)`, do not create process                 |
| RT33 | Access clearance.                                            | The actual argv, cwd, shell is the same as before the amendment; Press original timeoutMs Implementation                           |
| RT34 | Revoke or policy tight while review is pending               | Re-check return post-reconciliation admission, block                                                                               |
| RT35 | Cancelled or timed out during review                         | `HookRunBlocked(workspace_hook_script_unavailable)`, do not create process, late results are ignored                               |
| RT36 | Remove or render unreadable the trusted entry to the session | Next time, Dispatch `HookRunBlocked(workspace_hook_script_unavailable)`, do not create process                                     |
| RT37 | None `scriptEntry` Project Hook and user/plugin Hook         | No review, same conduct as before amendment                                                                                        |

### 24.4 Protocol / Desktop Continuous

| ID   | scene                                                           | Projected                                                                                    |
| ---- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| PD01 | Host domain capability true                                     | Creates domain request and program                                                           |
| PD02 | Host domain capability false/Missing                            | No unknown method; project Hook blocked                                                      |
| PD03 | desktop capable attachment                                      | Updates of hints; Only user clicks on Hooks Settings                                         |
| PD04 | desktop renderer reload                                         | Runtme maintain; Reconnect and restore the same source                                       |
| PD05 | `workspaceHookReview` kind                                      | No disguise. permission/userInput/askUserQuestion                                            |
| PD06 | More than AsskUserQuestion 300 seconds                          | Oh, no. auto-accept; Until independence, deadline.                                           |
| PD07 | Leave Hooks Settings                                            | No, no, no. Maintaining an appointment                                                       |
| PD08 | hint Dismiss                                                    | Update renderer local hides only, do not call decision API                                   |
| PD09 | I'm not sure what you're talking about, client body. clientMode | Neglect/denial; Use condition                                                                |
| PD10 | Zod schema                                                      | request/projection/decision/command Runtime validation                                       |
| PD11 | Prompt triggerping pending Hook                                 | turn immediate implementation; Review low still requires a visible request                   |
| PD12 | current Runtime unavailable                                     | (a) The service active loss immediately lapses; The next command is not to be hit.           |
| PD13 | Any Normal RPC Cut!                                             | Use default protocol watchdog; No, it's not. Workspace Hook review global relief             |
| PD14 | Runtme Review + new blow generation 1                           | Process Researched Protection; New blow take over                                            |
| PD15 | cold-resume First prompt encounter pending Hook                 | Prompt immediately execute, sending hook skipping, hints appear                              |
| PD16 | First watchdog ends                                             | Compand maintained failed/uncertain; Latecommit does not return terminal                     |
| PD17 | Different blowRequested UnpassedSsessionResumed                 | Consider stale/error event; Could not close temporary folder:%s                              |
| PD18 | "Renderer common client"                                        | Old disconnect/effect No new binding may be cleared or overridden; Settings cannot be reused |

### 24.5 Mobile Web Replayable / Owner Route

| ID   | scene                                | Projected                                                                |
| ---- | ------------------------------------ | ------------------------------------------------------------------------ |
| PR01 | mobile capable attachment            | Restoring from review snapshot                                           |
| PR02 | gap/resync                           | Full snapshot apply restores authority, no new stelrow                   |
| PR03 | mobile refresh                       | Do Not Create Independence Runtime/Host, do not resolve to blocked       |
| PR04 | desktop/mobile Meanwhile, decision   | Only the current generation is accepted as the first effective response. |
| PR05 | stale runId / wrong task/workspace   | owner/lease Reject                                                       |
| PR06 | remote workspace route               | Carry it all the way. workspaceIdentity + remoteSessionId                |
| PR07 | mobile decision ACK Unknown          | query command status; Do not automatically rediscover sensitive          |
| PR08 | Runtime logEpoch/Process replacement | Old decision does not replay; Create new review                          |
| PR09 | old mobile client                    | No answer; Other Capable Clinic or Deadline processing                   |
| PR10 | mobile gap                           | Do not pause                                                             |
| PR11 | blocking projection                  | Not Normal owner-only Content filter swallows                            |
| PR12 | relay/main inspection                | Not held Trust/review snapshot business state                            |

### 24.6 CLI / Headless

| ID    | scene                                   | Projected                                                     |
| ----- | --------------------------------------- | ------------------------------------------------------------- |
| CLI01 | non-TTY First run                       | Sending Hook Skipped, output bundle/declaration Best Guidance |
| CLI02 | status --json                           | Output                                                        |
| CLI03 | Grant precision                         | Only decalation hit after that.                               |
| CLI04 | TTY index select +digest verification   | index only selector, final validation of digest               |
| CLI05 | all-current + Correct Book              | Write exact messages for the current configured items         |
| CLI06 | all-current + stale bundle              | Refuse, not write                                             |
| CLI07 | revoke exact/all                        | Remove target and enhance security review                     |
| CLI08 | Missing / Environment variable sideways | fail closed                                                   |
| CLI09 | Resume and have no prisoner Trust       | Hook skipped;\_Other Organiser                                |

### 24.7 Deep Link Regression

| ID    | scene                                | Projected                                           |
| ----- | ------------------------------------ | --------------------------------------------------- |
| SEC01 | Open a malicious directory           | (a) Open reservation; Hook still needs Trust        |
| SEC02 | Confirm open but undispatch          | Do not execute, do not automatically open the audit |
| SEC03 | First Dispatch does not create Trust | Hook, no, no, no, no.                               |
| SEC04 | UNC/network deep link                | Previously rejected by Filesystem program           |
| SEC05 | Host domain capability false         | fail closed                                         |
| SEC06 | Deep link after resume               | Still passing through                               |
| SEC07 | deep link + mobile remote attach     | Not around. identity/replayable/owner route         |

## Phased implementation plan

### Chase 0: Contractors and Safety Test first

- Solidize two layers, state/admission/reason Maps;
- Solid reviewFlow/generation/supersede, Host/Client capability, continuous/replayable - I don't think so.
- Look schema exhaustive lock;
- Increase startup/resume/async/auto-resolution/replayable/toggle Pre-red security test for race;
- Creates gold testes for the current hard block.

**The exit conditions:** schema external, startup+resume, AsskUserQuestion quarantine, old non-writing trust, mobile replayable not bypassing the own route exist; Project candidate is still not enforceable.

#### Phase 0 Achievement Record (2026-08-06)

\_Other Organiser

- Add `workspace-hook-trust` capacitates, solidify trust state, admission class, reason code, two-layer input with immutable bundle snapshot;
- Create exhaustive field with the current Adapter reality Hook Zod Schema manifest/golden test, trust canonication has to be significantly updated when adding an executing field;
- V4 protocol Add a new independent `workspaceHookReview` request/decision/response target cons, and solidified reviewFlow, generation, interaction, workspace/session/run \_Other Organiser
- V4 Host/Client Capability uses the "wire alternative, missing = false" backward compatibility strategy; Current Host/UI Do Not Declare `true` Avoiding project admission/UI (b) False support when not yet connected;
- Desktop continuous delta uses the same texting input scheme as Mobile replayable snapshot; This kind ban on carrying AsskUserQuestion `autoResolution`;
- Add a new element `workspaceHookReview` Kind, no succession or injection of AsskUserQuestion 60/300 seconds countdown;
- Add `respond_workspace_hook_review`, Reuse `commandRequestId + workspaceKey + taskId + runId` It's all there is. owner/lease/stale-run envelope; Only schema, actually handler left to Phase 5 at this stage;
- Hook Lifecycle acceptance `sourceKind=project` And hold on. client-visible; Settings Audit UI is not yet connected, so there are now generic Dialogs, notifications and sessions permission/userInput The logo shall not be downgraded to reflect the reQuest;
- startup, resume, async project Hook hard-block @Goldentests has been created; Phase 0 was still achieved by `normalizeProjectConfig()` Strip the project hooks, candidate has not been retained and does not generate an execute callback. Phase 1 has been added to isolation without changing an executeable hard block candidate/snapshot side-channel.

PHase 0 Security Conclusion:

- (a) Project Hook continues to perform default deny, with no extension of current behaviour compared to the pre-repair baseline;
- Old Host/Client I don't know, I don't know, I don't know, I don't know.
- This stage should not be interpreted as "trust workspace Hook"; The real truth remains the follow-up phase.

### Phase 1: Discovery Snapshot, Digest Alignment with Settings

- Keep Project Hook Candidates;
- Realized values and immutable protocols;
- Reuse timeout/max-output resolver;
- Rendering Runtme every resource as a source of authority for Settings qualified state;
- `.agents/.claude` Photo by Compatibility Grows and Trust Snapshot;
- `.pixcode/config.json` Atoms mutation productive.

** Exit terms: ** Settings versus Runtme `hooks.enabled` The default, source, editable, configured dates are fully consistent; Unknown passthrough is not consumed by Runtme; Project Hook is still not implemented.

#### Case 1 Achievement record (2026-08-06)

\_Other Organiser

- Add Node-only `@pixcode/shared/workspace-hook-discovery` subpath, CLI Adapter shared configuration path discovery with Settlings Service, Hook Schema, configured gate, timeout/max-output Together with digest/snapshot builder; Lord `@pixcode/shared` browser-safe The entrance is not exported. Node-only Achieved;
- Automatically discovers continued compliance with existing ones root-to-cwd Semantics, support `pixcode.json`,`.pixcode/config.json` Added Visibility to End `projectConfigPath`; Not Git workspace only scans cwd and does not expand the parent directory discovery;
- `loadProjectConfigFile()` Save the valid project Hook declaration in independence `hookCandidate` Channels, and generate `config_project_hooks_pending_trust`;`normalizeProjectConfig()` Continue stripping from exclusive Patch `hooks` Candidate, do not enter. `mergeConfigs()` I don't know what you're talking about, configured runner or callback control;
- Achieved `hookDeclarationDigest` and `bundleDigest`: description digest oversource identity/order, event, matcher/order, command/process args, command async/shell I don't know, I've got a problem with this, but I've got a problem. `statusMessage` Unknown passthrough and configured parties do not enter the registry data; confided dates and source root to bookle digger;
- Snapshot double-checked and frozen by means of contacts schema; JSON The blanks and the key sequences don't affect the top, `timeout`/`timeoutMs` (a) The semantic equivalent of the same value as the restolver;
- solidified gate to `sourceRootEnabled = source.enabled !== false`,`declarationEnabled = hook.enabled !== false`,`runtimeHooksEnabled = merged hooks.enabled === true` We'll decide between the three. `configuredEnabled`; Only the Gate changes remain unchanged and changes the booklet digest;
- Core used runner `resolveWorkspaceHookTimeoutMs()` and `resolveWorkspaceHookMaxOutputBytes()`, avoid a numerical border split between Trust canonicalization and real runner;
- Settings `loadHooks()` Return to the same canonical `workspaceHookSnapshot` Hookrow exposed. `configuredState`,`workspaceHook` and `editable`; Only current workspace `.pixcode/config.json` Editable, consor config, `pixcode.json` and visible configuration read-only;
- `.agents/.claude` Compatibilityrows maintain disabled/read-only, does not enter the number of Trust snapshots, buttons or pending; Write only user config and current workspace while saving settings `.pixcode/config.json`................................................................... ancestor/project Copy the statement to the current document;
- Add `.pixcode/config.json` Atoms mutation premit: along with directories temp file written, `fsync`,`close` After that, atomic name; Keep the original file and clear the file before the name fails;
- Local Item 1 existing `workspaceIdentity?.trim() || workspacePath` Semantics, and explicitly not called `realpath`.

Phase 1 Security Conclusion:

- Project Hook is still defaultd; Case 1 allows statements to be found, comparable, visible and does not expand;
- Candidate snapshot and exclusive Runtime config are two separate passages; Current `result.config.hooks.events` Does not contain project Hook, startup/resume/async Hard block continues;
- Unknown passthrough can only be parsed to remain, not enter digest and not consumed by Runtme; Any new Runtime execution fields must still be updated first, first, with the contacts, canonication, schema version and exhaustive tests;
- Current Host/UI - I'm sorry. - I'm sorry. Trust story, managed policy, security review, Runtime admission, review low and resonese handler not yet realized;
- Therefore, Phase 1 cannot be interpreted as a project workspace Hook Trust enabled to hold hard block until it enters Phase 2/3.

### Phase 2: Trust Domain, Policy and Security Review

#### Phase 2 Implementing Decision (2026-08-06 freeze)

- ** Layer**: Pure Trust evaluation, Policy and security review `@pixcode/core`, read-only memory; File path, lock, atom JSON Recovered with damage `@pixcode/adapters`; Contracts carry only published data schema.
- **Trust store path**: use trusted user CLI Story root `security/workspace-hook-trust-v1.json`. Read only user config `storage.dir`; Do not use project config, workspace files, environment variables or `resolveWorkspaceStorageDir()` Covers the location of the security record.
- ** Concurrent with atomic**: single process mutation; Use the same directory across processes `wx` lock file, lock lock and reread the document store, then set file `write -> fsync -> close -> rename` Submits an exact pedestal grant or revoke, avoiding loss of update and partial writing.
- **Content**: security directory used user-only mode, store/temp/lock File Use `0600`; Permission settings cannot be reduced to relaxed writing.
- ** Damage restored**: schema/JSON Move the original file atom to `.corrupt-<timestamp>`, currently load back empty index with `workspace_hooks_trust_store_corrupt` All of it. All of it. Only the new and visible form of trust must be created to make it clean.
- **GC**: current usage record, recent usage/authorization and simultaneous imposition max-record (a) The ceiling; GC is the same atomic matter as custom, does not delete the current or just creates a record.
- ** Policy**: Repository is currently not satisfactory Runtime/Remote Universality of ownership requirements managed-settings Provider, therefore V1 uses special read-only `WorkspaceHookPolicyProvider`. Default built-in policy as `user_decides`; programvider read/validation failed to fail-closed Any snapshot, workspace file cannot be a policy source.
- **Security review**: host-level coordonator held for each workspace identity `{coordinatorEpoch,counter}`; The changes in the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, the media, and the media. Dispatch date compares memory only to review, and does not recalculate files, networks, discovery or digest.
- **Revoke**: exact withdrawal can be withdrawn; Revoke does not force the process to start, but immediately increases the review and prevents follow-up dispacing.

- per-entry I'm sorry, I'm sorry, I'm sorry.
- Workspace security review and memory Trust/policy indexes;
- managed-settings policy projecter, complete with three modes;
- Atoms Trust store, damage recovery, GC, co-authoring test.

**The exit conditions:** public Trust, policy hot update, revoke carche invalidation can be stabilized without UI, dispatch date not required I/O.

#### Case 2 Achievement record (2026-08-06)

\_Other Organiser

- Added values with trust store, record, managed policy and security review; Store schema refuses to repeat `workspaceIdentity + hookDeclarationDigest` key;
- Trust record only from immutable snapshot and opaque `reviewItemId` Construct, renderer is unable to submit digest, command or protocol; record save source/order/matcher slot for diagnosis and precision only `stale_digest` Recognize, do not change permission key;
- Core Add Host `WorkspaceHookTrustCoordinator`, memory maintenance per-workspace security revision;
- Achieved `deny > allow_trusted_only > user_decides(persistent > pending)` \_Other Organiser policy projecter read/validation failed to convert to fail-closed deny;`allow_trusted_only` Ban the creation of a new paper Trust;
- policy hot update, personal record replacement and revoke workspace review; `validateSecurityRevision()` (a) For pure memory O(1) past path, no file, network, discovery or data calculation;
- Revoke clears memory pheromones and immediately invalidates the old review; Show value marker `revoked` Exact as slot old record display `stale_digest`;
- Add Adapters user-only `FileWorkspaceHookTrustStore`, the default path is trusted user CLI Story root `security/workspace-hook-trust-v1.json`; Relative `storage.dir` binding user home, not drifting with workspace cwd;
- Use Queue & Cross Examples within Process `wx` Lock, reread the key store, then use the top `write -> fsync -> close -> rename` Atom Submission; No partial records or lost update;
- Security Directory Force `0700`, store/temp/lock Force `0600`; Failed to maintain original store and clean before name temp/lock;
- JSON/schema Atom backup for damage `.corrupt-<timestamp>`, loads back empty logs and corrupt state, evaluation fair closed; Only follow-up publicity creates clean stock;
- GC keeps current records and recent records and applies them without deleting them max-age/max-record ceiling.

Pakistan 2 Security Conclusion:

- Chase 2 has created multiple memory security domains and durables for use in Runtme, but has not yet inserted project program capable Hook runner;
- Current Runtime appointment, review review response handler with Host/UI Capability is still not enabled, so project Hook continues hard block;
- Please 3 must only be constructed from the current immutable snapshot and verified before every dispatch.

### Case 3: Runtime Mission and Hook Lifecycle

- shared `runSessionStartHooks(source)` activation admission;
- per-dispatch security revision gate;
- provenance-preserving mixed-source insertion;
- async/background Before dispatch date;
- project source client-visible lifecycle/projection.

#### Phase 3 Freezing of Implementation Decisions (2026-08-06)

1. ** Trust store Bootstream does not change App Constructive Compact**
   - `createPixCodeApp()` (a) Continue to synchronize returns; Bootstrap Create Once `workspaceHookTrustReady` Promise, step complete. user-only Trust store path resolution with `load()`;
   - Promise only waits before the first event occurs. After loading successfully, the host repaints and store status are filled to the host level; Loading failed to convert to `corrupt/fail-closed` Memory status, unblocked user/plugin/internal Hook and the main mission;
   - Every time Hook Dispatch prohibits waiting for this Promise, reading files, accessing networks, re-opening or recalculating data.

2. **Core uses a visible Runte mission port without relying on Adapter**
   - `AgentRuntimeDeps` Only receiving Core-defined `WorkspaceHookRuntimeAdmissionPort`;
   - Bootstream combines immutable snapshot, Trust coordinator with readinies Promise;
   - Core Hook Runner only consumes synchronization of admission port per-entry Deciment, does not directly read Trust store or project config.

3. ** Callback only from immutable snapshot materialize**
   - Case 3 does not reset project config `RuntimeConfigPatch`, and does not reread disks after approval;
   - snapshot entry is converted field by field to the supported field required by the existing configured Hook callback, which has been consolidated using snapshot `resolvedTimeoutMs`,`resolvedMaxOutputBytes`, command/process args, async/shell With provenance;
   - `reviewItemId -> hookDeclarationDigest` The map only exists in the case of Runtemission. renderer/Host Still cannot construct an enforceable callback.

4. **Shared action with per-dispatch Gate Division of Labour**

```text
createPixCodeApp (sync)
  -> create coordinator
  -> start workspaceHookTrustReady (async store load)
  -> construct Runtime with immutable snapshot + admission port

runSessionStartHooks(startup|resume|fork|clear|compact)
  -> await admission.activate(source)
  -> evaluate current snapshot from in-memory indexes
  -> cache {admittedSet, securityRevision}
  -> dispatch matching registrations

for each project registration
  -> gate before HookRunStarted
  -> revision equal + digest admitted: O(1) allow
  -> revision changed: synchronous in-memory snapshot re-evaluation
  -> denied/pending/revoked/policy: emit HookRunBlocked only
  -> allowed: create foreground callback or async/background Promise
```

5. **Blocked Lifecycle does not disguise failure or block the main mission**
   - Created without trust, policy Danny, revoke, currupt store and base snapshot client-visible `HookRunBlocked`;
   - `descriptor.sourceKind=project`,`errorCode` Use stability `WorkspaceHookReasonCode`,`outcome=blocked`;
   - Admission block does not set the Hook Output Layer `preventContinuation`, so just skip the project Hook, user/plugin/internal Hook continues with the main mission;
   - ♪ Gate has to be on `HookRunStarted`, stdin temp file, ExchangePort and async Promise before they are created.

6. **Mixed-source ordering**
   - The relative order of the existing available listings remains unchanged;
   - Insert each event, project registrations into the last order of snapshot after user registration, first internal/plugin Before registration;
   - Mailbox and so on registered international Hook after continued detention;
   - Blocked project contribution `HookRunBlocked`, does not reset or swallow neighbouring sources.

7. **case 3 does not create interactive request**
   - This is the only time we can get through. pre-trusted I don't know, private records with Runtme enforcement; sending item default blocked-and-continue;
   - Trust transition, not allowed. `activate()` Waiting for manual decision; The extension must not change. per-dispatch gate border with snapshot situation.

** terms of withdrawal:** startup/resume/async Unable to bypass; Fast path no documents/network/discovery; Blocked project source visible and without prejudice to other Hook sequences.

#### Case 3 Achievement record (2026-08-06)

\_Other Organiser

- Core Add `WorkspaceHookRuntimeAdmissionPort` and snapshot-bound Examples of admissions; First time `activate(startup|resume|clear|compact)` Waiting once, after per-dispatch Only the memory comparison and the exact data set;
- `runSessionStartHooks()` Yes. runner/null-runner Before judgement, call admission, startup/resume Together, the future. clear/compact (a) Automatic succession of call points;
- Only from immutable `WorkspaceHookBundleSnapshot` Materialize project callback, using snapshot-in-house timeout/max-output, command/process args, async/shell and source path, without rereading disks after approval;
- project-only ♪ Workspace even normaled ♪ `runtimeConfig.hooks.enabled=false` Still creating gad runners; Cannot enter Export Port;
- `InMemoryHookRunner` Yes. `HookRunStarted`, stdin temp file, Export Port and background project to synchronize mission date; Blacked async Hook does not generate backstage tasks;
- pending/revoked/policy/corrupt/mismatch Use stable code generation `HookRunBlocked`, descriptor maintains `sourceKind=project` and client-visible; Skipping only project intesty without blocking the main task;
- mixed-source Press user project internal/plugin Insert, the relative order of the original source does not change the order of registration after the mailbox;
- Bootstrap Add a new step user-only Trust store bootstrap:`createPixCodeApp()` Keep Synchronization, First Session Start Action waiting for store load; Failed to RAM fail-closed- without prejudice to other sources;
- Units and Bootstream integration tests overwrite sending startup, exact user, revoke review, policy hot Danny, snapshot mismattch, blocked async, mixed-source Order, startup/resume Shared hard, and real trust store execution.

Phase 3 Security Conclusion:

- Project Runtume cannot bypass Trust from the project subject config exclusive merge, resume or async branch;
- Every project Dipshot passes through the skyline, fast path. I/O;
- Phase 3 adoption of pending items on independent delivery blocked-and-continue; Phase 4 has access to unique Review Flow, old/ incompetent Host still maintains the fail-closed Behavior.

### Case 4: Review Flow, Atomic Toggle and Desktop UI

#### Phase 4 Freezing of Implementation Decision (2026-08-06)

1. ** Review State of Authority in Runtime Security Handle, Not Renderer / Settlings Service**
   - Core Add Pure Field `WorkspaceHookReviewFlowRegistry`, only manage `reviewFlowId + generation + interactionId`, deadline, current immutable snapshot and first-valid-decision;
   - Bootstrap. `WorkspaceHookRuntimeSecurity` Grouping, registry, Trust coordonator, user-only Trust store and restricted review/toggle/revoke controller;
   - UI, Host,`IHooksService` No direct access. coordinator/store, only opaque `reviewItemId` With the current generation target.

2. \*\* Activation does not wait for review, old/ incompetent
   - `WorkspaceHookRuntimeAdmission.activate()` Only finish studies and memory evaluate; This round is a direct jump;
   - Only create/repeat when requested by the user; Readline does not write Trust or negative decisions;
   - Host capacity does not detect unknown method when missing, maintain blocked-and-continue.

3. **Desktop continuous uses special SessionEvent / protection, no more generic Dialog**
   - Add Workspace Hook review requested/resolved/superseded/config-error Lifecycle event, mapd by conversion process `pendingInteractions[kind=workspaceHookReview]`;
   - Desktop Leader gets the current generation from substantive snapshot; No more autonavigation under house arrest, changed to a chat base resident tip, which is opened only when users click "to verify" `set up → hook → workspace`; Close settings, cut tab or send render reloads without sending decision;
   - `V4InteractionDialogs` Continue to clearly skip the kind, Settings panel to use small workspace consumption consumption program without copying Runtime authority status.

4. **Desion uses independent v4 company, not leaving `resolveInteraction`**
   - Add `respondWorkspaceHookReview` We're gonna have to include... `workspaceIdentity + bundleDigest + reviewFlowId + generation + interactionId` With decision;
   - Handler, just call. `PixCodeApp.respondWorkspaceHookReview()` Limited API; Runtime verification session/workspace/bundle/current \_Other Organiser
   - unknown, resolved, supersed, expired or snapshot mismatch returns stable readon, never write stock; With multi-end simultaneous only the first commission succeeded.

5. ** Toggle allows changes only to current valid data**
   - Current Runme Runner is pre-registered for all data in snapshot; Is it possible? configured/trusted By dispatch date from current mission snapshot;
   - Callback still binds the executable fields. Toggle doesn't change declaration status, so it can be safely reused; Manual Edit command/args Callback immediately caused change and blocked;
   - V1 report contreller toggle API Add, delete or rewrite the content of the declaration, which will be handled by the next Runtime materialization.

6. **Atomic toggle and generation swap are fixed**

```text
generation n + bundle Bn
  -> acquire workspace mutation lock
  -> rebuild disk snapshot and require digest == Bn
  -> validate editable reviewItemId and mutate only enabled gate
  -> temp write -> fsync -> close -> atomic rename
  -> invalidate Bn admission + mark generation n superseded
  -> rebuild immutable snapshot Bn+1
  -> admission.replaceSnapshot(Bn+1)
  -> atomically publish generation n+1
```

- Could not close temporary folder:%s Rename generation n never recovers after success
- Name but failed entry fail-closed Invalaided Status and Release configuration-error The old respone and the old callback can't be executed.

7. \*_Trust/revoke _ The present document was not edited before being sent to the United Nations translation services.
   - Present Trust: store atom grant, succeed and then records applied to coordinator and raise view; STORE failed without changing memory;
   - Revoke present: first store atom update, successful update;
   - Reactivation of evaluate certificate snapshot after each period, and only activated from the same snapshot exact digest set.

8. **Capability merged with Settings**
   - Case 4 Declared Desktop Host only if the data is available at the same time as Settings UI `workspaceHookReview=true` It's just a declaration from the Desktop Leader. `workspaceHookReviewUi=true`; Missing is always interpreted as false;
   - Settings exposes active record; displays currently available profiled 3rd floor date; and supersedes current record; If the current Runtime has a pendulum, by Runtume protection trust/effective State overwrites static results.

- Specialing input and independence timeout;
- reviewFlow/generation registry;
- Desktop continuous admission/review ...............................................................................................................................
- workspace mutation lock, atomic toggle, supersede/rebuild;
- Disktop Hooks Settings article by article Trust and configuration switch process;
- old Host/client fail-closed.

** Exit condition: ** Old restone after toggle never writes Trust, disabled Hook without running from old snapshot, closing window/reload keeping pending.

#### Case 4 Achievement record (2026-08-06)

\_Other Organiser

- Core Add Runtime-owned `WorkspaceHookReviewFlowRegistry`, re-enacting re-enactment, stand-alone, first-valid-decision, superseded/stale Refuse, reject, dismiss/close No decision versus timeout fail-closed;
- `WorkspaceHookRuntimeAdmission` Support needs review port and dynamic snapshot replacement/invalidation; Continue without waiting for review, no review port blocked-and-continue;
- Bootstream grouping of individual cases Trust store, coordonator, admission, review constroller and mutation port; First, Revew Lifecycle. `SessionEventStore` Go back to the program;
- Adopts the current Trust store-first, memory-second Order;(a) Close, overtime or disconnect without creating authorization records;
- Add a new sharing layer with atoms `.pixcode/config.json` Toggle productive, modified snapshot only allowed `enabled` Gate, and execute the tempwrite fsync/close → atomic rename;
- Bootstrap Add process-global Workspace migration lock, execute the lock within the lock. `Bn` Exact copare, atom writing and `Bn+1` rebuild; This post is part of our special coverage Global Voices 2011.
- After the last two weeks, the old team was sent to the police. Failed to publish rebuild configuration-error, the old callback and the old restone cannot be reinstated;
- Contracts/Protocol v4 Add `WorkspaceHookReviewRequested/Settled/Superseded` Sessionevent, dedicated to sending protection, and `respondWorkspaceHookReview`,`toggleWorkspaceHookReviewItem`,`revokeWorkspaceHookTrust` Three separate orders; Do not reuse generic dialog or `resolveInteraction`;
- Disktop continuous Host and renderer declarations `workspaceHookReview` / `workspaceHookReviewUi` capability; Still working on false;
- Renderer registers via substantive review; No more autonavigation under house arrest, change to a permanent reminder, and the user clicks "to verify" to open `set up → hook → workspace`; Close settings, cut pages and render reload do not generate Trust determination;
- Settings List achieves line-by-line line-by-line content trust and ability toggle; Delete the independent panel, batch operation, status badge and current UI revoke entry;
- Normal Hooks Settings discovery superimpose only read trust record; No trusted row displays a valid run switch for trust and lock-down;
- Settings can be submitted by independent session committee when they are active and without a send-off `workspaceIdentity + current bundleDigest + hookDeclarationDigest` exact revoke; Runtime accepts only the current existence of digital snapshot, stale bundle or snapshot; If revoke occurs in pending review, Runtime subsede old generation and post updates `revoked` projection;
- UI maintains the previous Settings style, only `text-ui-*` Token, do not create an independent Trust Dialog; Relevant controller/renderer Keep the file to no more than 400 lines.

Authentication overwrite:

- Core review/admission_Other Organiser first-valid, stale/superseded, snapshot replacement, command/args change, disabled/enabled Callback with fail-closed;
- Bootstream: selected Trust, pending exact revoke, revoke promotion refresh, atomic toggle, process-global lock, rebuild failure, Desktop capable request → decision → settled event;
- Protocol/projection: dedicated command schema, session/target mismatch, stable rejection reason, requested/settled/superseded pending interaction;
- Shared/Services/UI: Atom writing integrity, approve-A/mutate-B Rejection, denial authority status status, corporate system and Settlings return action.

Phase 4 Security Conclusion:

- renderer/Settings Service still does not hold Trust Store or Coordonator; All Trust/revoke/toggle The current Runtme security handle is eventually verified and submitted;
- Review attachment, toggle and revoke bound to immutable snapshot effect; The old generation, the old bookle and the unknown lack can't change Trust;
- COMPURRED GATE AND TRUST GATE CONTINUED DECLARING, DIVISIVELY NOT ENFORCED, EVEN TRUST; Revoke upgrade security review, only affecting follow-up dispatch, not killing processes already initiated;
- Desktop Capable Path to Support Inside old Host/client, UI Capability Missing and Transient Disconnect will not automatically authorize or block turn.

### Phase 5: Mobile Replayable / Remote / CLI

- conversation snapshot/delta , and then we'll see if we can find out.
- responsive mobile Hooks Settings;
- client capability, owner/lease/stale-run response route;
- replayable gap/resync, ACK query, runtime epoch change;
- CLI status/review/grant/revoke;
- remote workspaceIdentity + remoteSessionId.

** terms of withdrawal:** desktop-continuous and mobile-replayable Use the same Runtme authority; Mobile phone refreshment remains unchanged; Multi-end simultaneous acceptance of only one deciment; CI Pre-trial accuracy declarations.

#### Phase 5 Achievement record (2026-08-06)

\_Other Organiser

- `workspaceHookReview` Activated tower extended to `sessionId + taskId + runId + remoteSessionId? + workspaceIdentity + bundleDigest + reviewFlowId + generation + interactionId`; Runtme registry. task/run/remote/snapshot/generation Same place. fail-closed Checking that the old commands of the program are not written in the Trust;
- I'm sorry, I'm sorry, I'm sorry. `runId` Change to create a new epoch token each time Runtme is created; restart/resume Later, enteraction will not be the same. sessionId (b) Misadmission; task realtime owner-command compatible schema carries abundle digest, but relay/main Trust story, snapshot or review review;
- `web-remote-replayable` Host declared visible as Desktop reported domain capacity; ClintHello, continue. `workspaceHookReviewUi=true` Declaration of independence UI capability, the old Clit mission still equals false; Of body clientMode/delivery The program will still be removed and covered by trusted communication facade;
- Mobile/Web From existing conversion snapshot/delta It's... `pendingInteractions[kind=workspaceHookReview]` Restore the same request; gap/resync Refresh and attachment only rebuild renderer subscription, not settle Runtme request; first-valid-decision This post is part of our special coverage Syria Protests 2011.
- The Hooks Settings line Trust supports narrow screen layouts; Desktop/Web Still sharing the same component, i18n and semantic token;
- Static exact refund carries and validates the remote workspace `remoteSessionId`; Trust not shared with path, different or remote session;
- renderer pending-command Registry review/toggle/revoke Record as sensitive digest: Network ACK If not clear, you can use it. `commands/query` Reconciliation, but localStorage No original Trust release, no automatic re-issuance across runtime epoch;
- Add `pixcode hooks trust status|review|grant|revoke` Output bundle/declaration DIGEST REASON COde; Exact grant verify the current digest; `--all-current` Force an example of the bookbook data and write it article by article; revoke support exact/all; Nothing. `--yes` or sideways of environmental variables;
- Headless project Hook Keep Hook Skipped, Continue, and in stderr JSON Mode is structured `workspaceHookTrust` Fields) output of workspace information, bookle, pending data and pretrust commands;
- Trusted embedder in independent App path available `PixCodeAppOptions.workspaceHookPolicy` Implanted static policy; Protocol Host must hold `WorkspaceHookPolicyProvider`, and inject the same example into the session Runtme with no session Settings trust. Neither of them. workspace/project The file is sorted. `deny`/`allow_trusted_only` It is still higher than our user persistent Trust;
- Workspace Hook CLI/discovery Use async for new path read/access/stat; Trust store migration continues to use locks, tempwrite, fsync and atomic name.

Phase 5 Route decision statement:

- Specification early recommends all response mandatory detour task-realtime owner bus. The current V4 architecture has been installed Desktop/Web/Mobile Write Path Unified to connection-scoped `sendConversationCommandV4 -> CLI CommandInbox`, the old bus only holds compatible schema; So it's not official. main/relay Trust own state, selected only by trusted communication CLI Runtme, by immutable rest task/run/remote/generation Target, do the final. owner/stale-run admission.
- Reservations task-realtime owner-command Schema is for the old replay compatibility with the wire integrity; Security authority is always the only one. CLI Runtime registry. This avoids copying between Main, Relay and Runtme lease/review Status, and still satisfied.

Phase 5 Security Conclusion:

- Desktop with Mobile/Web Only two of the same Runtme request presentation/command attachment; Refresh, gap and multiple ends do not create a second trust order;
- remote route, runtime epoch, bundle/generation Rejects any mismatch with the status item subset, and refuses to occur before the status status status;
- CLI/Headless Only trust the current declaration or exact booklet, not with the path wildcard, `--yes`, environmental variables or self-authorization of content;
- The source is still trusted. bootstrap/embedder port; The project file cannot change policy mode or policy review.

### Case 6: Docs, Telemetry and Rollout

- Update security, remote control structures and user files;
- metrics/reason codes/generation diagnostics;
- feature flag, greyscale, rollback exercises;
- Remove or move old `config_project_hooks_ignored` The case.

**Quit conditions:** Default behaviour, rollback path, Desktop/Mobile The regression and user diagnosis can be verified.

#### Phase 6 Achievement record (2026-08-06)

- `PixCodeAppOptions.workspaceHookTrustEnabled` Betted bootstrap rollout date; Common App default is false. PixCode Protocol Desktop/Web/Mobile Workspace Host displays the truth; workspace/project Configure and environment variables cannot set the value.
- Runtime retains project Hook when flag closes snapshot/blocked Livecycle, but do not create trust store adapter, reads, does not create review, returns all dispatch `workspace_hooks_feature_disabled`; Trust file is maintained as it is.
- Follow 3-5 admission when flag opens; managed `deny` Continues above the paper Trust and takes effect through security review at the next date.
- Use existing `Logger` Port Increase Stability `workspace_hook.*` Structured: reported crime, self-contained prisoner Trust, timeout stale/superseded, snapshot mismatch, policy blocked, Trust store failure, toggle/write/rebuild - No, no, no.
- Tellemetry only records reason/action/generation I'm working on a workspace education. SHA-256 (a) Short summaries, and bundle/declaration A brief summary of the top; No records of company, script content, source path, Trust payload or resonese body. Runtme admission policy/store/mismatch The event was heavy and the logs were avoided using the Hook HF.
- Headless diagnostics keep the real Runtime block ready; rollout-off Output `workspace_hooks_feature_disabled`♪ And not by being ♪ CLI Static status overwrites pending.
- Removes the old run-time code `config_project_hooks_ignored` code/i18n mapping; Discovery `config_project_hooks_pending_trust` Runtime Lifelessle gave specific details.
- Update `docs/security/deep-link-project-trust-boundary.md`,`docs/web-remote-control/web-remote-control-architecture.md`,`docs/hooks-runtime-contract.md`, add `docs/workspace-hook-trust-user-guide.md`.

#### Case 6 Final acceptance and inspection records (2026-08-06)

- Bootstream Focus regression: 5 test documents, 19 test passed; Overwrite registry/controller/mutation Runtme admission and Trust CLI domain.
- CLI/Headless Focus regression: `hooks trust` 4 tests passed; headless pending-trust and rollout-off Diagnostics 2 tests passed.
- Phase 0-5 returns are maintained through: Contractors 1 file/6 test, Adapters 4 test 76 test, Core 4 file/26 test, Shared/Services/UI 9 files/66 tests.
- Type and build check passed: Shared, Contractors, Adapters, Core, Bootstream, CLI, Services, UI; Bootstrap finished again after telemetry helper splits.
- Change range Lint with `git diff --check` Pass. Authentication Environment As Node `v22.22.2` Node, the warehouse statement. `24.14.0` The results are not affected by the fact that only engine warning is produced.
- Actual CLI smoke finished: `status → pending_trust`, exact `grant → trusted_persistent`, exact `revoke → pending_trust`; Grant returns the current data return with status, without using a wildcard or a hidden authorization.
- Final Disktop Start Audit found CLI Common for esbuild `@pixcode/shared` The liaas will wrongly swallow the new one. Node-only subpath; Already `@pixcode/shared/workspace-hook-discovery` I'll add precision to that. `pnpm --dir apps/pixcode-cli/packages/cli build:desktop-agent` Re-adoption.
- Add No harm UAT (a) A list of the sixture generalors and a gradual manual acceptance; Trust, toggle and digest-change The operation is performed manually by the manufacturer and is not replaced by UI automation for final acceptance.
- ♪ Not established ♪ Workspace Hook Trust unrelated core full baseline failure factored into this PHase exit condition; This Case exit judgement to list focus regressions, types/builds, lint and CLI Smoke is the rule.

Phase 6 security conclusion: closing rollout gate is reversible hard block, does not interpret flag as trust and does not delete user records; After opening the Gate, still have to pass through the managed policy, exact data, snapshot/generation Validation with owner route.

## Rollout and Rollback

### 26.1 Feature flag

Controls "Whether or not to allow access to the Trust process" with trusted runtime feaut flav. Universal App plant default false; PixCode Protocol workspace Host is currently opening dramatically at the trusted Bootstream border:

```text
workspaceHookTrustEnabled = false
  -> Keep the current hard block
workspaceHookTrustEnabled = true
  -> Use this specification for admission
```

The flag cannot represent " automatic trust ", nor can it be set by repositiry or environment variables.

### 26.2 Roll back

In the event of security problems:

- Close feau flag;
- Runtume restore hard block project Hook;
- Trust store, but not read;
- (b) Not delete user records and avoid the unprovoked loss of choice after repair;
- A managed emergency body can immediately cover all records and take effect at the next instance.

### 26.3 Data migration

Trust store scheme failed:

- (a) Backup the original file;
- fail closed;
- Remind users to re-examine;
- Continue without trying to loosely resolve the unknown field;
- When the semantic version changes, the old record can be retained for audit but defaulted; Repetition may not be automatic on the sole ground of "minor version" unless there is a verifiable migration program.

---

## 27. Risk and mitigation

| Risk                                                 | Impact                               | Mitigation                                                                        |
| ---------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------- |
| User misperceived script content verified            | Oversecurity                         | Clearly only the current statement of Trust; Script dependent on inaccessible     |
| snapshot does not match execution                    | Approval A Implementation B          | immutable snapshot + generation mapping                                           |
| After toggle execute old capable snapshot            | Visible Disable                      | atomic mutation; The old generation was supposed; Only wait/execut a new snapshot |
| Old generation late                                  | Error                                | generation/interaction Verification; Stabled and stabilized                       |
| Missing fields                                       | Semantic changes are not reviewed.   | canonical exhaustive tests                                                        |
| resume/Futures round                                 | Not mandated to implement            | shared SessionStart guard                                                         |
| Async starts before gate                             | Unauthorized back-office execution   | gate at HookRunStarted/background Before Dispatch                                 |
| gate Each Read Disk                                  | Thermal Path Performance/Competition | security review O(1) last path + memory references                                |
| Universal input Autoccept                            | Quiet authorization                  | Independent kind; Permanent Close auto-resolution; Timeout only expired request   |
| renderer/mobile Suspended miscalculated as a denial. | Inconsistency in mandate behaviour   | I'm sorry, but I'm sorry. snapshot/reannounce Restore                             |
| Replayable semantics spread to desktop               | Complicated main desktop link        | clientMode/deliveryProfile (b) Borders; Disktop only                              |
| Mobile bypass owner/stale-run                        | Response error Runtime               | owner/lease + task/run/workspace/generation Verify                                |
| Create an independent Runtme for mobile phones       | identity/grant Fork                  | Force shared-host attachment                                                      |
| relay/main Hold report status                        | Cross/restore fork                   | Only pass and route, business status remains. CLI Runtime                         |
| Settings/Runtime Default inconsistent                | UI Misdirection                      | Single authority                                                                  |
| Settings Configure Non-atomic Writing                | Watcher Read Part JSON               | temp + flush/close + atomic rename                                                |
| Project source is classified as international        | blocked/executed It's invisible.     | Extension HookSourceKind/HookConfigSource/display metadata                        |
| Multi-end/multi-window conflict                      | Repeat                               | flow lock; Current source first-valid-wins                                        |
| Trust store growth                                   | Disk/audit noise                     | There's a boundary. GC/compaction                                                 |
| "Remote uncertainty"                                 | Error Reuse                          | workspaceIdentity + remoteSessionId                                               |
| Revoke has started the process to continue           | Projected shortfall                  | (b) To refrain explicitly from killing; Security review to stop follow-up         |
| Old Host/Client Not supported                        | It's a death or a fake success.      | Double layer of capability; other Capable client or safe timeout                  |
| Command exposure                                     | UI/telemetry Leak.                   | sanitizer; No complete command.                                                   |
| Runtme Reboot Zombie report                          | New blow development forever         | "Separated Remusted Revealed; Single authority; Compare only with low             |
| Runtme, play input                                   | Duplicate or cross epoch succession  | Old input does not automatically replay, user re-offset                           |

## 28. The issue of openness

The following questions do not change the security semantics that have been identified, but the project parameters need to be solidified before they are achieved:

1. **CLI Final name**: `pixcode hooks trust ...` Or a shorter name; TTY You can use the index selection, but ultimately you have to verify the digest.
2. ** Long-term regularization of local workspace awareness**: Phase 1 to be used for the time being `workspaceIdentity?.trim() || workspacePath` and do not call `realpath`; It is still necessary to decide whether to introduce a versioned education resolution and a verifiable migration before Trust store landfall.
3. **Trust store cross Desktop/CLI Final unification of story root**: Phase 2 achieved user CLI Story root `security/workspace-hook-trust-v1.json`, and project cannot be overwritten; The Desktop Host access requires to confirm whether the same path is re-used or is mapd to the same device field through a trusted store projecter.
4. ** Audit of final value**: current recommendation 10 minutes; Values can be adjusted, but maturity only allows immutable rest to expire, does not write the user 's decision, reconnect does not reset.
5. **TrustRecord GC parameter**: last-used Thresholds, audit retention periods, maximum number of records and manual clearance orders.
6. **command/args De-sensitization rules**: token, URL Query, header, credential, and others, use the example of gold in Sanitizer.
7. **Managed policy external source connection**: Phace 2 frozen and achieved a dedicated read-only protocol interface with fail-closed Semantics; The organization's strategic sources will still have to be accessed by Phase 5.
8. **Secure review follow-up optimization**: Chase 2 adopted per-workspace global counter; Runtme benchmark is evaluated after completion per-declaration We're going to have to go back to the hospital, visit, V1 doesn't weaken the gate.
9. ** There is no hint for Capable client**: Desktop Notification, Mobile Banner, or only task pending row for specific products.
10. ** Configure a successful but failed snapshot rebuild portal**: provide "open source file/re-test resolution" or automatically watcher retry; Either way, keep fail closed.
11. ** Submitted or not `--require-workspace-hooks`**: Autonomy failed at any of the required Hook sskiped.
12. ** Archiving of the drafts**: inclusion of user-provided design screenshots or internal design links in a reviewable design annex.
13. ** No session trust life cycle**: read-only Agent The free time and failed feedback of control plain can be optimized, but do not create hidden tab or bypass Agent Canonical snapshot overvalidation.

## 29. Acceptance and inspection standards

This function will only be completed if the following conditions are met:

1. No Trust project Hook in Desktop, CLI, Remote They are not able to do it, they are not able to do it.
2. Activity board in shared `runSessionStartHooks(source)` Every time you're on the map, security review date;
3. Same as real schema, timeout arias, unknown passthrough not consumed by Runtme;
4. `workspaceHookReview` AskUserQuestion auto-accept; Independent timeout does not write Trust or negative decisions;
5. Review, digest, export use of the same immutable power, prohibition of approval of A to execute B;
6. Epidemic toggle use of atom writing, old generation built, new generation; Disable Hook cannot be executed from the old snapshot;
7. superseded/expired/stale Respone don't write Trust, return visible;
8. Settings and Runtme use the same configured resource, top-level enabled default syntax;
9. Ancestral/Evident Source Only, Compatibility Hooks does not enter Trust snapshot;
10. `HookSourceKind`,`HookConfigSource`, display metadata support client-visible project source;
11. Desktop `desktop-continuous` Restore semantics without using replayable; Render reload keeping Runtme pending request;
12. Mobile `web-remote-replayable` From snapshot/resume Resume sending review, do not create independence Runtime/Host;
13. mobile/remote ♪ ♪ Backsoons ♪ owner/lease/stale-run, check workspaceIdentity, remoteSessionId, task/run/generation;
14. No analysis, no replacement; Runtme restart invalidates old interation;
15. Desktop and cell phones can all respond in style. `set up → hook → workspace` Completion of the article-by-article Trust; Old clients are not able to respond automatically;
16. Multi-end simultaneous acceptance of only the first valid decision of the current generation;
17. I'm sorry, I'm sorry, I'm sorry, but I'm sorry. UI operations trust only current rows;
18. `WorkspaceHookReviewDecision` Only non-empty, non-repeated. `trust_selected.reviewItemIds`;
19. `deny/user_decides/allow_trusted_only` Three policy modes conform to § 19.1;
20. Security review last path without files, networks, discovery or booklet recalculations;
21. Async does not create backstage dispac; Revoke does not kill the initiated process but prevents follow-up.
22. `stale_digest`,`revoked` They're all set to sending missions; Close, time out, Dismiss does not produce user decisions;
23. Project Hook Lifecycle is visible to client, blocked map stable and pretrust protocol does not pass through the bottom error text;
24. Host failed closed and provided precision CLI diagnostics; None task/session The Settings Trust Agent Repeat and do not create hidden questions;
25. deep link UNC/The network path and workspace defence do not retreat;
26. Returns multi-configuration, worktree, symlink, draft/live, partial admission, resume, async, toggle race, desktop reconnect, mobile gap/resync I don't know.
27. Turn not wait; I'm going to send in the current round. `HookRunBlocked`, the chat hint only leads to external clearance;
28. Trust only affects the future of nature. - I've been through a session Start without running;
29. After Runtime unviable Service no longer cached/re-used program client, the next command will get a new Runtume;
30. Runtime cleanup old canonical review, new low generation 1 ready to take over; The old authorization order is not automatic;
31. Renderer reconnected, old command client cleanup/effect New cannot be deleted or overwrited command/review Binding, Settings must be sent to the current client.

## 30. Conclusions

This specification selects ** article by article, workspace, default, Settings-centered Enduring trust, immutable review of authority, Runtime double layer admission, and Desktop continuous/Mobile replayable model sharing the same Runtume status**. Turn on the door without waiting for a review, passing Hook this round, being permanently posted, and being trusted by the user on a case-by-case basis, the authorization only affects future natural events.

It's not taking away the existing one. deep-link Safely repaired, get Desktop with mobile phone users in response mode `set up → hook → workspace` Checked for workspace Hook. Runtme Freeze snapshot, Verify generation/digests Holds a pending request and security review; Host/relay I'm just in charge of capability, prevention, regulation and owner route. Toggle under audit by atomic writing supersede/rebuild Ensures that the user Disable will not continue with the old snapshot after.

V1 Workspace wildcard, which intentionally does not provide confidence in future changes, does not verify scripts rely on closed packages, does not allow the freeing of headless silently, and does not introduce separate security pages that are cut off from existing settings.
