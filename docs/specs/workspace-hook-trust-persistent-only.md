# Workspace Hook Enduring Trust Simplified Specifications

> Status: 2026-08-13 Product syntax confirmed as Workspace The latest factual sources of the Hook Trust Interactive and Status Model. In an old document `Allow once`,`Keep blocked`,`trust_all` This post is part of our special coverage Global Voices 2011.

## Objectives

Workspace Hook retains only one type of user authorization: to build lasting trust in a precise Hook declaration in the current working area.

- Configure the switch to only control whether Hook is enabled.
- Trust buttons only create lasting Trust without switching configurations; Visibility is from Settings Static Trust snapshots, which do not depend on whether Runtme reported low.
- Do not display buttons or "trusted" badges when trusted.
- Do not show " need to verify" "non-determinous trust" or "will/can not run" when you do not trust.
- Not provided Workspace This mandate, all trust or this session for Hook is exclusive to stop this operation.
- Common Tool Permissions `Allow once` Not in this function, not affected.

## 2. Impact Brief

### 2.1 Alterations

| Layer         | Current change                                                                                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| presentation  | Remove the independent audit panel and line state badge; Untrusted line always displays Trust buttons on the left side of a valid running switch                         |
| validation    | Continue checking workspace information, bookdust, review low generation, interaction, review item, and verify the same received letter before all Settings Trust status |
| commit-effect | Users can only submit single or specified entries                                                                                                                        |
| persistence   | Still in use user-owned Trust store, `workspaceIdentity + hookDeclarationDigest` Keys                                                                                    |
| recovery      | continuous/replayable Continue projecting; Trust does not write timeout, disconnection and page closure                                                                  |

### 2.2 UI Surface Matrix

| Surface                            | Presentation/local status                                                                                                                  | Submission portal                                                                                                                                                 | State of Authority                                                                                           | Multi-Eternity Boundary                                                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Settings / Hooks / Workspace Okay. | Hook Configuration and Static Trust Store Clip Decision button/switch presentation; Active review request provides only actionable sources | Runtume review; None task/session Timescale Workspace Level Agent RPC Retest snapshot and submit precise data by the same managed policy program injected by Host | Runtime review controller / workspace pretrust authority + shared managed policy provider + user Trust store | Desktop shares components with Web; Remote must be carried `workspaceIdentity` / `remoteSessionId`; Do not create hidden trust |
| Session Composer Hook Icon         | `workspaceHookAdmission.pendingCount`                                                                                                      | `requestWorkspaceHookReview` After opening Hooks Settings                                                                                                         | Runtime admission projection                                                                                 | Desktop continuous; Web remote recoverable from snapshot                                                                       |
| Runtime dispatch gate              | canonical snapshot evaluation                                                                                                              | No UI sidewalk                                                                                                                                                    | Trust coordinator + security revision                                                                        | All SessionStart/tool Dispatch shares the same date                                                                            |

### 2.3 Relationships that must be examined

- `must-inspect`: shared protocol; shared scheme; review controlr; Trust coordinator; Hooks Settings line component; i18n and related tests.
- `should-inspect`: Hook icon float, continuous/replayable This post is part of our special coverage Global Voices 2011.
- `invariant-only`: Normal Tool Permissions `Allow once` I'm sorry, I'm sorry, I'm sorry.
- `evidence-only`: old audit panels, once-grant/session-family Test and UAT (a) Documentation; They are used to prove clean-up integrity and no longer define product behaviour.

The code chart service is not available in this working environment; Impact side by repository `dep:refs`, protocol call chains and cross-checking of precise text references. This time, it's already missing. Workspace Hook Trust Capability, Settlings Surface, Ender binding, Runtme Controller and Trust Store complement the situation graph.

## 3. State model

The user trust status retains only two types of syntax:

```text
                         Hook declaration digest changes
                    ┌──────────────────────────────────┐
                    │                                  v
               ┌──────────┐ Click “Trust” ┌──────────┐
               │ untrusted│ ────────────────────> │ trusted  │
               └──────────┘ Accurate verification + Atom placement └───────────┘
                    ^                                  │
                    └──────────── exact revoke ────────┘
```

Configure status and trust is in contact:

| configured | trusted | Inline Operations                                                                          | Runtme results                               |
| ---------- | ------- | ------------------------------------------------------------------------------------------ | -------------------------------------------- |
| off        | no      | Show a valid run switch for Trust and lock-off                                             | Not implemented                              |
| on         | no      | Displays a valid run switch for trust and lock-down; Do not rewrite original configuration | Skip and report                              |
| off        | yes     | Show closed configuration switches only                                                    | Not implemented                              |
| on         | yes     | Show only open configuration switches                                                      | Execute through other policy / snapshot gate |

When the switch is not trusted, it is shown as " current running " and is therefore closed and not operational; Original `configuredEnabled` Still in the workspace configuration. If it was, `on`, lasting trust is successful and after the Settings switches are updated, and the switch is automatically restored to the opening; If it was `off`, remains closed but becomes operational after trust. Open Settings, display lock switches or start Trust not to quietly re-write workspace configurations for interface effects.

`blocked_policy` And the Trust store corrupt is still the reason for Runtme's security, but it is no longer disguised as a user trust option, nor is it stacked with product badges in the Hook line. When the policy does not allow the user to write Trust, the trust operation must be rejected by the service and readable error shown.

## 4. User interaction

```text
Session discovery enabled + untrusted Hook, or Settings static discovery of any untrusted Hook
  -> Runtime natural events still skip Hook, turn continues
  -> Users enter Hooks settings through the Hook icon floating layer or by themselves
  -> Static Trust status immediately shows "Trust" with a valid running switch locked off
  -> After clicking, the current session review flow will be reused first.
  -> When there is currently no task/session, the canonical snapshot is rediscovered via workspace-level read-only Agent RPC
  -> Verify mutation authority using the same trusted managed policy provider as the session runtime
  -> Only user_decides can continue; deny / allow_trusted_only returns stable reason code and does not write store
  -> Submit this line after matching workspaceIdentity + bundleDigest + hookDeclarationDigest at the same time
  -> Runtime checks immutable generation and current bundle
  -> Trust store atomic placement, security revision increment
  -> The list refreshes; the "Trust" button for this row disappears
  -> Other untrusted rows keep button available
```

buttons must be disabled during the process to prevent double-click duplicate submissions; Keeps the button when it fails and shows localization errors. The line itself can still enter the editor, and the button click must stop bubbles and not open the editing form by mistake. (b) The buttons must still be displayed and operational when there is no active session committee binding; Hooks service can only forward requests to workspace level Agent Trust ability, cannot write yourself Trust Store. The portal may not create hidden tags or use static Settings snapshots as a direct basis for authorization; Agent It must be rediscovered and accurately compared before submission.

## 5. Time and life cycle

- Trust only works in the future when it happens, and does not retroactively execute events that have been bypassed.
- ♪ Skipped ♪ `SessionStart` The second and third prompt runs not currently at the table; It's the first real session Start in the next time. task/session) Run.
- Only review deadline makes immutable current expired and closes the current operating snapshot without writing negative decisions and not clearing missions.
- Page closes, leaves Settings, breaks the link, and ignores the icon do not change Trust.
- A successful button disappears after a partial trust; If there are still pending items, Runtme release new profiles, other buttons remain available.

Time series:

```text
Renderer              V4/Bootstrap                 Core / Trust Store
   │ Click "Trust" for untrusted rows │ │
   ├─ session exists: request review ─> open/reuse flow │
   ├─ No session: workspace grant ─> rediscover snapshot │
   ├─ exact item decision ─>│ validate identity/bundle/flow│
   │                        ├─────────────────────────────>│ atomic grant
   │                        │<─────────────────────────────┤ revision + evaluation
   │<─ settled old flow ────┤                              │
   │<─ requested next flow ─┤ (only when there is still pending) │
   │ refresh Hooks list     │                              │
   │ button press persistent Trust disappears │
```

## 6. Consistency in agreements and areas

`WorkspaceHookReviewDecision` Keep only:

```ts
{
  action: "trust_selected";
  reviewItemIds: string[];
}
```

Delete Workspace Hook-only:

- `allow_once` / `trust_all` / `keep_blocked` decision;
- `WorkspaceHookOnceGrant`, once Grant Map and `trusted_once`;
- session-family Our block and `blocked_user`;
- Timeout automatic user decision;
- SessionStart lazy catch-up;
- Independent review panel, all/multi-choice controls, multiple-state badges and corresponding i18n/test-id/telemetry Branch.

(a) retain the exact revoke as a bottom and other existing access capability; The current Hook list does not show the unbutton.

## 7. Non-variant

1. Statements of undeterred trust will not be implemented at any dispatch entrance.
2. Trust status must be bound `workspaceKey = workspaceIdentity?.trim() || workspacePath` With precision. Review binding and route press `workspaceKey` Matching; Trust record's reading and writing key is the shared trust education calculated by the searchver. Trust capability for managed workspace is a source repository, and the rest of workspace trust capacity is equal to `workspaceKey`(See `workspace-hook-trust.md` D23).
3. Remote workspace may not be degraded to just press `workspacePath` Judgement.
4. statée genre, bondle change, snapshot, item and policy rejected all of them. Settings No session trust and session review must read the same host injection `WorkspaceHookPolicyProvider`:`deny` Back `workspace_hooks_blocked_by_policy`, `allow_trusted_only` Back `workspace_hooks_policy_requires_pretrust`, neither must store transfer. UI or workspace/project The configuration should not provide or overwrite this program.
5. Trust store is located in a user-owned storage; Workspace file cannot be trusted.
6. Desktop continuous does not spell mobile recovery available; Mobile replayable without bypassing snapshot/gap/owner Boundary.
7. UI does not directly call Repo; Settings through existing command/service Baseary submission.

## Case Planning and Croping

### Confirmed

| Case  | Setup                                                                                                         | Action                                     | Assertions                                                                                                                                                                                                                                                                                              | Evidence                                                   |
| ----- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| WHT01 | enabled + untrusted                                                                                           | Open Hooks Settings                        | Show only trust and switch, no state badge                                                                                                                                                                                                                                                              | UI + Runtime request item                                  |
| WHT02 | Disabled + untrusted, current immutable report                                                                | Click Trust                                | (a) Pre-determinable trust; The configuration is still closed; Buttons Gone                                                                                                                                                                                                                             | UI + Trust store                                           |
| WHT03 | Multiple untrusted                                                                                            | Trust one of them.                         | (a) The article alone is set aside/disappeared; Keep the rest operational through the next generation                                                                                                                                                                                                   | Protocol + store + UI                                      |
| WHT04 | Trusted SsessionStart has been skipped                                                                        | Current task issue                         | (b) No running; Next natural session Start of a new session to run                                                                                                                                                                                                                                      | Runtime lifecycle                                          |
| WHT05 | pending review                                                                                                | Timeout/Closure/Disconnection              | Trust No change, sending admission No change, re-request                                                                                                                                                                                                                                                | Protocol projection + store                                |
| WHT06 | Semantic changes in the trusted declaration                                                                   | Update/Next evaluation                     | New digest untrusted, button re-emerges, old record does not authorize new declaration                                                                                                                                                                                                                  | Digest + UI + runtime gate                                 |
| WHT07 | Local and remote tab use the same `workspacePath`, remote has an independent character                        | Local Settings Find review/command binding | I'm not sure if I'm going to be able to hit you, but I'm going to hit you. Remote capability cannot be used as a local submission channel through path fallback                                                                                                                                         | UI store                                                   |
| WHT08 | Explicit project config and auto-discovery Points to the same document, or the candidate contains damage JSON | Runtime and Settings construct snapshots   | The same canonical source only once; Losing candidates are still the same, both sides agree                                                                                                                                                                                                             | adapters + shared discovery                                |
| WHT09 | Hook icon float currently visible                                                                             | Click Ignore; Then the bookle change       | Current bookle hides immediately; New bookle re-show; Command reject record only services/UI Normative log                                                                                                                                                                                              | UI interaction                                             |
| WHT10 | Same snapshot requests successively or submitted for two identical decisions                                  | `requestReview` / `respond`                | Flow created and regulated only once; Trust just dropped once, submitted twice                                                                                                                                                                                                                          | bootstrap controller                                       |
| WHT11 | Trust is atomized, but deadline finishes the old drop                                                         | Controller portal submission results       | Pressed return and sent only once; We can't misinform a successful authorization.                                                                                                                                                                                                                       | bootstrap controller + store                               |
| WHT12 | Trust store return received an empty list; Windows rename briefly occupied                                    | revoke / atomic write                      | Empty list rejected as invalid input; `undefined` Still means cancel all workspaces; EPERM/EBUSY/EACCES We've got to try again.                                                                                                                                                                         | adapters persistence                                       |
| WHT13 | Settings static snapshot is untrusted, currently no review input, but exists as workspace session             | Open Workspace Hooks; Click Trust          | button is immediately visible; Switches show off and lock; Request first, receive the same undundle immutable request before submitting the document Trust                                                                                                                                              | UI store + bootstrap controller                            |
| WHT14 | Only exists configured-disabled + untrusted Hook, or no session currently                                     | Request / Open Settings                    | Controller allows the construction of low; (a) The buttons that can still be clicked without company binding, through workspace grant-based trust; Do not rewrite workspace configuration for any display                                                                                               | UI + bootstrap controller + services/Agent RPC             |
| WHT15 | Nothing. task/session, Settings snapshot expired or Trust store corrupted before clicking                     | Click Trust                                | Agent Rediscover snapshot; bundle/digest Fail closed, trust, create no question                                                                                                                                                                                                                         | shared protocol + bootstrap pretrust + UI                  |
| WHT16 | Nothing. task/session♪ Most managed policy ♪ `user_decides` / `deny` / `allow_trusted_only`                   | Settings click Trust                       | `user_decides` I'm not going to be able to get into the exact grant; `deny` Back `workspace_hooks_blocked_by_policy`;`allow_trusted_only` Back `workspace_hooks_policy_requires_pretrust`; The latter two are not called, nor are they allowed to remain effective at the subsequent policy relaxation. | protocol server + shared policy provider + Trust store spy |

### Cut the branches.

- `allow once × session family × restart`: The product has been deleted and is no longer listed.
- `keep blocked × timeout × dismiss`: All three are classified as "No Trustment" without negative decision-making.
- `trust all × configured enabled`: delete independent actions; Batch selection does not belong to the current minimum UI.
- `trusted badge × will run badge × configured badge`: Delete the extrapolation display to avoid a combination of explosions and false promises.
- theme/locale/client Mode is not safe to do full-time Cartesian. UI Single-Specify CE and Theme Token, Share programption continuous/replayable Boundary.

## 9. Validation

- Shared/contracts_Other Organiser `trust_selected`; Old action rejected.
- Core: Press only the paper Trust admission; None once/user-block/catch-up Status.
- Bootstream: old low settle after trust and release text promotion for the remaining pending; Timeout doesn't write state.
- UI: buttons are visible by static untrusted state; requires request, workspace when no session Agent RPC Re-validation and lasting trust; Untrusted switches are closed and locked to active status; (a) Disappear when successful; Status badge with old Panel is not rendered.
- Return: Real CLI desktop-agent build,`pnpm typecheck`,`pnpm lint`, Trust orientation test, provider re-engineering test.

## 10. Review fixes no variables

This section records the binding effect after 2026-08-13 review; They only repair the problems of isolation, certainty and reliability and do not expand the product ' s state.

1. Reader Find review/command Count the current time first `workspaceKey`. Binding self-contained `workspaceIdentity` It can only be strictly equal to the key; Only local binding that does not have an input itself is allowed `workspacePath` fallback. Remote tab of the same path must not be the submission channel for the local Trust button.
2. Runtume and Settings must be shared `discoverWorkspaceHookConfigPaths` No. of candidates and canonical-path Go over the results. Explicit path may not be added by bypassing this function; Loading failed candidates still account for missing order, avoiding the overall misalignment of the follow-up statement.
3. The Hook icon ignores a local, non-sustainable state of the environment, but the click must trigger the retrofitting of the component immediately; Key still is `sessionId + bundleDigest`, so the bundle changes and suggests natural recovery.
4. Controller's only production entrance is... `requestReview`. Repeated requests for the same pending low must be reused with the low and subvisor; , and then send the attachment by stringing by controller. Trust store has to be successfully closed, even if the deadline prevents the old flow from resolve, and only sent once.
5. Trust stock revoke parameters remain strict: `undefined` (b) Means that the workspace record is revoked; Non-empty arrays are for undoing accuracy; Empty array is called wrong and must be rejected before any IO. Atom name yes Windows `EPERM` / `EBUSY` / `EACCES` Short-term occupancy is repeated with a stairwell, and other errors return immediately.
6. Workspace Hook review no longer connects to generic typer or parked-turn dual-ACK The chain of failure. Only share agreements that are actually consumed by common application, core blow and task realtime schema/Type.
7. Settings Static Trust status determines only display, not representation status. When a session is being held, Trust must wait for the same workspace activity, the same book type data, and include the target reviewItemId It's an immutable request; No session binding has to workspace Agent RPC Rediscover canonical snapshot, and match workspace awareness, booklet digest with declaration digest. Timeout, break-up or bundle change of both paths was equal to fail closed.
8. `requestReview` "Whether or not items are pending" `configuredEnabled` Filter. Configure switches with Trust positive: disabled authentication allows for pre-trust, but does not run; The lock display without trusting the switch cannot be rewritten for the profile.
9. Workspace Pretrust protocol `reasonCode` It's a clear list. No bottom load. `Error.message`. Known publicly domain recon accurate access; An abnormal uniform map containing absolute paths, user names, configurations or any unknown text is as `workspace_hooks_config_unreadable`. It's a low-level anomaly. Agent/Host/UI The agreed border returns.
10. Protocol Host must create or receive the only recipient `WorkspaceHookPolicyProvider`, and inject the same example into the session Runtme with no session Settings pretrust. Trust must be discovered and any trust store IO/mutation Read policy before: Only `user_decides` (a) Writable; `deny` and `allow_trusted_only` Return separately `workspace_hooks_blocked_by_policy` and `workspace_hooks_policy_requires_pretrust`. Local Administrator CLI If pre-trial capacity is retained, it must continue with Settings RPC Different visible entrances cannot be reused for normal UI access.
