# Marketing Touch: navigate and copy_text Protocol Plan

Updated: 2026-09-11. Status: the client is integrated and macOS isolated App verification passed; server version/platform delivery and statistical criteria still need joint debugging, and this is not a launched declaration.

For the existing implementation, see [Marketing Touch client integration](marketing-touch-client.md). A document update does not mean the new actions are already deliverable.

## 1. Scope

| Action             | Status                             | Purpose                                                                        |
| ------------------ | ---------------------------------- | ------------------------------------------------------------------------------ |
| close              | Implemented, retained              | Close marketing content                                                        |
| open_url           | Implemented, retained              | Open an HTTP/HTTPS web page                                                    |
| claim_pixcode_plan | Implemented, retained              | Reuse eligibility, security validation, and the claim flow                     |
| navigate           | New this round, client implemented | Settings sections, provider settings, plugin marketplace and detail navigation |
| copy_text          | New this round, client implemented | Copy raw plain text without executing it                                       |

Explicitly not done: `create_task`, `select_model`, filling in prompts, installing/enabling plugins, automatic authorization, workspace selection, and starting feature guides. The old claim flow's logic automatically switching plan connections and models must not be restored.

Unchanged: pure-image Banners, empty-copy buttons, ghost circular transparent close/loading, presentation after resources are ready, formal 10-minute/test 30-second polling, server-decided redelivery, and Hero ZIP validation and sandbox mechanisms.

## 2. Common delivery structure

```json
{
  "text": { "format": "plaintext", "content": "Open the plugin marketplace", "style": null },
  "action": { "type": "navigate", "args": { "page": "plugin_marketplace" } }
}
```

| Location                       | Presentation and operation                                                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| banner.buttons[]               | At most one close and one ordinary action; the ordinary action binds the whole image, its copy may be empty, and it only supplements the accessibility label |
| popup.buttons[]                | Visible buttons of a standalone popup                                                                                                                        |
| banner.success_popup.buttons[] | Visible buttons of the success-result popup                                                                                                                  |

No top-level banner.action is added and no action array is used. Text keeps the existing plaintext/html/markdown and optional/null style contract, without injecting style directly into the DOM.

## 3. navigate parameters

Four top-level pages are defined: settings, plugin_marketplace, upgrade, and rewards. Stable protocol identifiers are mapped by the client to existing entries, without exposing route paths or component names to the server.

| Parameter   | Type   | Required | Constraints                                                                                |
| ----------- | ------ | -------- | ------------------------------------------------------------------------------------------ |
| page        | Enum   | Yes      | settings / plugin_marketplace / upgrade / rewards                                          |
| section     | Enum   | No       | Used only with settings, taking the allowlist in the table below                           |
| provider_id | String | No       | Used only with settings + models, the actual stable provider identifier                    |
| plugin_id   | String | No       | Used only with plugin_marketplace, the complete plugin identifier from the trusted catalog |

IDs are non-empty and at most 128 characters. Optional fields are omitted rather than represented by null. New-action args strictly validate unknown fields, enums, and parameter combinations; outer delivery keeps the existing single-item isolation policy.

### Invite friends

`{"type":"navigate","args":{"page":"rewards"}}` accepts no other parameters, and the old page=referrals is no longer accepted. It opens the rewards center at /{cn|en}/rewards, and the old /{cn|en}/referrals is no longer supported. Banner, popup buttons, and resource-package interactions share the original action dispatch and confirm reporting. Client support does not mean the server has begun delivery.

After RewardsProvider receives navigation, a logged-in user opens directly; a not-logged-in user requests the unified app-login and records this loginAttemptId. After success with the user ready it opens; cancellation, failure, or attempt replacement clears it; it does not reopen due to a later unrelated login. This pending intent does not live in the marketing controller that is rebuilt after login. Confirm means the navigation intent was received, not that login or award issuance succeeded; nothing is newly or repeatedly reported.

```text
navigate(rewards) → RewardsProvider → Logged in: open
                                      → Not logged in: record the login attempt ID
                                          → Same ID succeeds with user ready: open once
                                          → Cancel/failure/new ID: clear
```

Desktop uses the existing isolated WebView, and Web/mobile use the existing HTTPS external open, without forwarding the App token. Language, theme, environment, and authentication follow the Rewards integration contract, without changing task and remote-control state.

### Settings section allowlist

| Page              | Delivered section | Current internal identifier |
| ----------------- | ----------------- | --------------------------- |
| General           | general           | general                     |
| Appearance        | appearance        | appearance                  |
| Model settings    | models            | modelProvider               |
| Browser control   | browser           | browser                     |
| Computer control  | computer_use      | computerUse                 |
| Memory            | memory            | memory                      |
| Subagents         | subagents         | subagents                   |
| Plugin management | plugins           | plugin                      |
| MCP servers       | mcp               | mcp                         |
| Skills            | skills            | skill                       |
| Commands          | commands          | commands                    |
| Hooks             | hooks             | hooks                       |
| Indexing          | indexing          | indexing                    |
| Usage statistics  | usage             | usage                       |

When section is omitted, the settings default/last section is followed; when already open, the existing settings page is activated. The bottom "Guide" is not an ordinary settings section and is not included this round. Internal historical identifiers such as plugins and automations must not be passed through as-is.

Open model settings:

```json
{ "type": "navigate", "args": { "page": "settings", "section": "models" } }
```

Locate a specified provider, locating only without switching model/plan/connection or automatically authorizing:

```json
{
  "type": "navigate",
  "args": { "page": "settings", "section": "models", "provider_id": "<actual provider identifier>" }
}
```

Open skills:

```json
{ "type": "navigate", "args": { "page": "settings", "section": "skills" } }
```

### Plugin management and plugin marketplace

| Target                        | Complete args                                                  | Boundary                                 |
| ----------------------------- | -------------------------------------------------------------- | ---------------------------------------- |
| Manage installed plugins      | `{"page":"settings","section":"plugins"}`                      | Opens only the management home           |
| Browse the plugin marketplace | `{"page":"plugin_marketplace"}`                                | Opens only the marketplace home          |
| Marketplace plugin detail     | `{"page":"plugin_marketplace","plugin_id":"name@marketplace"}` | Shows only the specified plugin's detail |

```json
{ "type": "navigate", "args": { "page": "settings", "section": "plugins" } }
```

```json
{ "type": "navigate", "args": { "page": "plugin_marketplace" } }
```

```json
{
  "type": "navigate",
  "args": { "page": "plugin_marketplace", "plugin_id": "<plugin name>@<marketplace identifier>" }
}
```

No independent page=plugin_detail is added; detail is uniformly expressed by plugin_marketplace + plugin_id. The current entry identifies plugins by "name@marketplace", actual values must come from the trusted catalog, and placeholders must not go live.

This round does not locate a specific installed plugin, support query search parameters, or automatically install, enable, or uninstall. When the specified plugin does not exist it fails explicitly without silently opening the home page.

No plans, help, or release_notes enums are added; external pages continue using open_url. Arbitrary internal routes, URLs, component names, local paths, or RPC methods are not accepted.

### Upgrade purchase entry supplement

`{"type":"navigate","args":{"page":"upgrade"}}` reuses the existing CodingPlanUpgradeDialogProvider and the embedded official-site purchase page, accepting no plan/provider/automatic-purchase parameters. The provider follows the current sidebar upgrade-target resolution. Only desktop supports the embedded webview; Web/mobile fail explicitly without creating a new purchase runtime.

```text
Marketing click -> current upgrade-entry inventory guard -> original purchase container -> webview dom-ready
              |                            |                 |
           Not ready: fail             Load failure/close: fail      confirm
              +----------------------------+                 |
                        Restore marketing content                      Close out marketing content
```

While waiting, the marketing Dialog is temporarily hidden with the Controller snapshot retained; a 30-second timeout/account change/unmount closes this pending container, and late events do not report success. The normal entry is unchanged. Login has moved into the official-site page and is no longer restored after an App login popup; the purchase page opening successfully means navigation succeeded, and later cancelling web login/closing the purchase page does not revoke confirm, does not equal purchase success, and places no order or payment. The original purchase-completion refresh is unchanged.

Acceptance: strictly reject extra upgrade fields; unavailable inventory and failure/close/cancel produce no confirm; after the real isolated webview is ready the marketing Popup disappears with exactly one confirm; existing upgrade-entry regression.

## 4. copy_text parameters and feedback

| Parameter | Type   | Required | Constraints                                                                                                |
| --------- | ------ | -------- | ---------------------------------------------------------------------------------------------------------- |
| text      | String | Yes      | At most 20,000 characters; whitespace-only content is rejected; original text and line breaks are retained |

```json
{
  "text": { "format": "plaintext", "content": "Copy prompt", "style": null },
  "action": {
    "type": "copy_text",
    "args": { "text": "Please help me review the code changes in the current workspace" }
  }
}
```

- Copy the raw plain text; even if it contains commands or HTML, it is not executed or parsed as executable content.
- It does not fill the input box, create a task, or send automatically.
- After success the Banner/Popup is retained and no success_popup is shown.
- A Popup button briefly shows the localized "Copied", then restores the original copy, reusing the common dialog's existing 2-second feedback.
- The Banner uses a localized success prompt without adding resident text.
- A write failure prompts and restores operability without showing false success.
- The user can click again, with each click actually performing the write; in-flight operations guard against repeated clicks.

No remote parameters such as close_after_action, report_type, or skip_confirmation are added; behavior is fixedly defined by the client per action.

## 5. Client execution and state

The Marketing Touch Controller remains the sole owner of marketing presentation and the current operation. Navigation/clipboard reuse existing features through narrow capability-adaptation entries, without simulating DOM clicks or directly modifying model, plugin, or task state.

```text
Banner / Popup buttons
        |
        v
Validate type, args, and current platform capability
        |
        v
Controller repeated-click guard
        +-- navigate --> navigation intent --> existing settings/marketplace entry
        |                                |
        |                                +--> confirm target takeover --> close out + confirm
        |
        +-- copy_text --> write success --> retain content + success prompt + confirm

Failure --> restore operable state + localized prompt, without reporting confirm
```

### Navigation adaptation

- Settings first registers the section/provider intent, then opens or activates the settings page, reusing setPendingSettingsSectionIntent and openSettingsTab.
- plugin_marketplace reuses the marketplace open and plugin locating entries.
- Existing entries' event/state updates are now supplemented by in-window one-time request correlation and success/failure confirmation; dispatching an event alone cannot claim the page is presented.
- The success criterion is the target page being active with the requested section/provider/plugin locating complete; already being in the target state can also confirm success.
- When the specified target does not exist it fails without silently falling back to the home page; when a list has not finished loading it waits for the existing load result, avoiding misjudgment.
- Existing mechanisms coordinate the marketing popup's and target page's modal layers, avoiding focus contention; failures retain/restore the retry entry.
- After navigate succeeds no success_popup is shown, avoiding covering the new page. This applies only to the new actions and does not change existing claim/external-link behavior.
- Only after claim_pixcode_plan succeeds is claim eligibility queried immediately. open_url/navigate/copy_text do not trigger that query, avoiding competition with asynchronous confirm that could reopen an already-closed old popup; normal timed polling and server redelivery are retained, without historical deduplication.
- The plugin marketplace lives in a workspace: after sending the marketplace intent, the original workspace is activated (with workspaceIdentity), and the target component validates the active workspace identity and list/detail state before confirming; mounting behind the settings layer cannot count as success.

### Clipboard adaptation

Reuse existing capabilities preferentially; add cross-platform adaptation when no unified entry exists. Triggered by a user click, it handles permissions, secure contexts, and host restrictions; feedback and reporting happen only after a successful write.

The common CloudContentDialog's internal navigate/copy_text dispatch and copy feedback are integrated with Marketing Touch. Navigation uses internal button IDs to associate the original args, avoiding loss of section/provider_id/plugin_id; the copy handler passes failures back to the common dialog, and only real success shows "Copied".

### Lifecycle and multi-device

- During an operation, the original Campaign, account generation, window, and request context are fixed; polling cannot replace the executing snapshot.
- The Banner image is unchanged, the close position uses transparent loading, and the pending repeated-click guard and close-interception policy are followed.
- Asynchronous capabilities must wait boundedly; concrete timeouts follow existing capabilities, without using fixed delays to fake success.
- After identity changes, target invalidation, or unmount, late results cannot reopen old marketing content, and old events cannot report with new credentials.
- Discarding late UI does not equal revoking navigation/copy side effects already produced; when a timeout result is unclear, side effects are not automatically repeated.
- Polling, resource caching, and same-ID redelivery rules are unchanged, and no Campaign history blacklist is added.

```text
Marketing Controller --> capability adaptation --> existing settings/marketplace/clipboard
Desktop tasks desktop-continuous ------> original real-time pipeline (unchanged)
Mobile tasks web-remote-replayable ---> original shared-host / recovery pipeline (unchanged)
```

Desktop/Web/mobile reuse components and capability interfaces without calling Electron APIs directly from shared UI. Platforms not supporting a page fail explicitly, with the server restricting delivery by version/platform in advance. No new Agent runtime is created, remote attachment, task flow, and workspace identity isolation are unchanged, and no arbitrary workspace paths are delivered.

## 6. Reporting rules

The existing interface continues to be used, with no new action_id:

```http
POST /api/v1/marketing/touch/action
Content-Type: application/json
X-Device-Mid: <valid UUID>
X-Client-Language: zh-CN
X-PixCode-App-Version: <actual App version>
Authorization: Bearer <attached when logged in>
```

```json
{ "campaign_id": "<original delivery ID>", "action_type": "confirm" }
```

The table below gives the client's target semantics; statistical rules for multiple events produced by retaining the view after copying require server confirmation before delivery opens.

| Event                                                 | Reporting                                     | Marketing content            |
| ----------------------------------------------------- | --------------------------------------------- | ---------------------------- |
| navigate success                                      | confirm                                       | Close                        |
| navigate failure                                      | Do not report success                         | Retain/restore with a prompt |
| copy_text success                                     | Report one confirm per actual successful copy | Retain                       |
| copy_text failure                                     | Do not report success                         | Retain with a prompt         |
| Close a standalone Popup/Banner after copying         | cancel                                        | Close                        |
| Close the claim-success result popup                  | Do not repeat cancel                          | Close                        |
| Execute a new navigation/copy inside the result popup | Report confirm after success                  | Handled per action           |
| Queries, resource downloads, and presentation         | Do not report show                            | Unchanged                    |

confirm/cancel are operation events, not mutually exclusive final conversion states. The same delivery can confirm multiple times and later still cancel; closing does not revoke copy success. Cross-polling deduplication must not be re-added for this.

The existing interface cannot distinguish which specific button within the same delivery, so button-level attribution is impossible, and fields are not unilaterally extended this round. When button copy is "Confirm" but action=close, cancel is still reported.

Anonymous users report device dimensions with a valid device UUID; after login, user and device are recorded. A reporting failure does not reverse business success or block the UI, does not automatically retry a POST with an uncertain result, and accepts no client time.

## 7. Failure, security, and compatibility

| Scenario                                           | Handling                                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Unknown action/page/section/field                  | Reject under the existing single-delivery isolation and record the reason, without affecting other legitimate placements |
| Target or capability disappears after presentation | Revalidate at click time, prompt failure, and execute no other action                                                    |
| Platform does not support the page                 | Prompt explicitly without compensating by creating a runtime                                                             |
| Clipboard permission/write failure                 | Do not prompt success or report confirm; allow the user to retry                                                         |
| Account change/unmount/target invalidation         | Invalidate old associations and discard late UI                                                                          |
| Timeout with an unclear result                     | Prompt to check state without automatically repeating side effects                                                       |
| Reporting failure                                  | Record desensitized without reversing navigation/copy                                                                    |

Arbitrary scripts, RPC, credentials, silent installs, global configuration changes, and paid operations are not accepted. Logs record only Campaign, action, result, and error code, without outputting credentials or complete copied text; the UI uses the existing logger.

New clients release first, then the server opens operational delivery by client version/platform, with clients retaining final validation. New deliveries incompatible with old clients must not be directly ramped. No capability negotiation interface is added this round.

## 8. Two-end changes and implementation order

| Scope                        | Work                                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| Server enums/models          | Register the two actions and strictly validate args by page/section                 |
| Settings navigation form     | Page/section dropdowns, with an optional provider for models                        |
| Marketplace navigation form  | Home page or a trusted-catalog specified plugin                                     |
| Copy form                    | Plain-text body with length and non-empty validation                                |
| Operations-to-client mapping | Clarify the copy body source without mixing button labels and body text             |
| Delivery policy              | Version/platform restrictions and confirmation of multi-event statistical semantics |
| Shared                       | Action discriminated unions and field and combination validation                    |
| Navigation adaptation        | Reuse entries and add request correlation and completion/failure feedback           |
| Clipboard adaptation         | Cross-platform writes and success/failure feedback                                  |
| Controller/presentation      | Navigation close-out, copy retention, pending, and reporting reuse                  |

Whether copy body text is configured directly on the operations side or references the existing i18n library is reviewed by the server; the client always receives the current language's final args.text and is not required to parse i18n keys.

Implementation order: confirm spec/event semantics → scan call boundaries → write Schema/behavior tests first → capability adaptation and Controller → two-end registration and version restrictions → isolated App E2E → real delivery joint debugging. The UI must not call the Repo directly, and no marketing-specific model/plugin state is created.

## 9. Acceptance matrix

| Category                    | Must verify                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Schema                      | All page/section values, missing/empty values, wrong combinations, unknown fields, length boundaries       |
| Settings                    | All sections, already-open reuse, default page, provider exists/does not exist/loading                     |
| Plugins                     | Management vs. marketplace distinction, home/detail, missing target, no automatic install/enable           |
| Side-effect-free navigation | No model switching, connection or configuration changes, or task creation                                  |
| Copy                        | Original text/line breaks/HTML plain text, success, permission failure, repeated copying                   |
| Presentation                | Navigation close-out, copy retention, neither triggers success_popup, failure recovery                     |
| Reporting                   | confirm/cancel, anonymous, close after copying, new actions in the result popup, reporting failure         |
| State                       | Repeated-click guards, account switching, unmount, target changes, timeouts, late results                  |
| UI                          | Empty-copy Banner, transparent close/loading, light/dark themes, Chinese/English, keyboard, narrow screens |
| Multi-device                | Desktop/mobile supported and unsupported paths, with task/remote pipelines unchanged                       |
| Regression                  | Claiming, closing, polling, same-ID redelivery, Hero ZIP validation and caching unchanged                  |

At implementation, update the spec, write tests before code, and run architecture, type, Lint, unit tests, and App E2E. Isolated fixture passing does not represent online eligibility, real security validation, or all-platform acceptance, and unverified paths must be listed separately.

### Implementation constraint supplement

Navigation uses in-window one-time request correlation, with the target component confirming after React commits; the wait cap is 30 seconds, cancellation/timeout cleans up the association without automatic retry. Provider locating changes only the settings page's selected node without calling connection-method save logic; plan providers under the same family locate to that family page, keeping the user's current connection method. Built-in providers' real IDs carry the builtin: prefix (for example builtin:account-provider) and display names cannot be used. Copying directly reuses the browser Clipboard API with a 10-second wait cap, without introducing Electron-specific calls.

## 10. Pre-launch pending confirmations

The operations/i18n source of copy body text; server multi-event statistics; actual provider and plugin identifier values; per-platform page availability; navigation completion feedback and per-capability timeouts.

Client completion standard: the two new actions and listed targets are implemented and pass isolated verification. The launch standard additionally requires two-end version/platform policy and reporting-semantics alignment; the external server is not modified this round.

## 11. Client verification record (2026-09-11)

- Upgrade-entry increment: 96 tests across 6 related unit-test files passed; 12 macOS Electron isolated App E2E tests passed, run `desktop-e2e-20260911061657474-p89925-d239ab3a54e48ea1`. Added strict upgrade parameters, one-time open-result notification and cancellation late-event guards, and scenarios for exactly one confirm after the real embedded purchase page is ready and no additional marketing reporting after closing the purchase page. The original purchase container is reused; marketing popup rendering is split into MarketingDialogs, keeping a single Controller. Real official-site login, ordering, and payment were not executed, and Windows/Linux/mobile real devices are unverified.
- 86 tests across 10 related unit-test files passed: Schema, button adaptation, repeated copying, close after copying, new actions in the result popup, timeout/cancellation, navigation correlation, and original claim/polling/cache regression.
- 11 macOS Electron isolated App E2E tests passed, run `desktop-e2e-20260911034056333-p11822-7b0e93cb78872140`. They include all 14 settings sections, provider locating with on-disk connection configuration unchanged, marketplace home/trusted-catalog detail, missing provider/plugin failures, real clipboard original text and repeated writes, simulated permission denial, and the confirm/cancel ledger; 5 old delivery/claim/ZIP regressions are retained.
- Runtime discovery and fixes: mounting the marketplace behind the settings layer cannot confirm success; the new actions do not follow the immediate query after claiming, avoiding competition between asynchronous reporting and old-delivery rechecking. Test fixtures correlate by single delivery so old reporting cannot clear new test data; the original same-campaign redelivery case is unchanged.
- `pnpm typecheck`, `pnpm --filter @pixcode/desktop typecheck:e2e`, `pnpm architecture:check --changed`, and changed-file format checks passed; `pnpm lint` had 0 errors / 46 pre-existing warnings.
- Under architecture-governance / React / e2e-case-lifecycle skill constraints, a single Controller, narrow navigation correlation, and target-component confirmation are retained; E2E remains manual-review/pending without self-promotion to the formal suite.
- Unverified: real server new-action delivery and multi-event statistics, real security validation, Windows/Linux/mobile real devices, and dual-theme narrow-screen manual visual acceptance. The external server was not modified this round and the App Mock entry is not restored; Hero ZIP remains unchanged.
