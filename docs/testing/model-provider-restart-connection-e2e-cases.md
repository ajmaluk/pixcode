# Model Provider Restart E2E Cases

## Feature scope

This group case fixes desktop-end local `desktop-continuous` The following model chooses to restore the boundary: App should restore the user's last-use and remaining available complete after restarting Provider/Model/Reasoning Selection. Current Structure Provider Family Governance continues to determine the current family connection; Old `mode/selectedKey` Do not participate in the current running judgement. Todo88 has been identified as historical data to be imported; This group restores a full Team identity cold starter to verify that the read border completes a one-way import.

## State authority

```text
Provider Family Connection Selection
          |
          +-----------------------+
                                  |
Persisted Model Selection         |
├─ providerId                     |
├─ modelId                        |
└─ options.reasoningLevel         |
          +-----------------------+
                                  v
                 App cold start -> Selection View
                                  |
                                  v
                       deferred draft -> initial request
```

- Test passed. `seedPersistedModelSelection(...)` (a) Writing the full group at once;
- (a) Prohibits the split between model and resoning, avoiding the construction of a ripping state that the user does not have to produce;
- Provider and whether the model is still available by Resolver/Registry/Selection View judgement;
- Toolbar provides only UI evidence, and the actual initial request remains responsible for proving the identity of the execution.

## Accepted cases

2026-09-07 Todo88 R05 Add: I26 Restarts the full old Team key from the old key that contains only the product/item. Use the real value of the OAuth mark `getCustomerInfo` (b) Responsive organizations; It is asserted that the complete new version of the connection is lasting, that old fields are retained, that the original non-first model is unchanged and actually sent. Query failed/undefined, not created API Key, common settings vary between networks and co-staves are covered by service tests.

| Catalog      | Case                                                                | Setup                                                                                        | Action                                             | Assertions / evidence                                                    | Status   |
| ------------ | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------ | -------- |
| I25 / MP-R01 | Restart Save AvailableDeepSeek                                      | Completely marked action points to the available DeepSeek                                    | Restart App                                        | Toolbar, deferred draft, initial request is DeepSeek.                    | covered  |
| I26 / MP-R02 | Restart ReserveAccount Provider First internal/non-indigenous model | Account Provider Exposure of multiple models, complete guidance pointing Highspeed           | Restart App                                        | I'm not going back. `models[0]`; toolbar/request Both. Highspeed         | covered  |
| I27 / MP-R03 | Old Star Plan Model Back Current Plan                               | Family currently connects to Team Plan, persisted action pointed to no longer available Plan | Restart App                                        | toolbar/request Back to Current Plan Default Model                       | covered  |
| I28 / MP-R04 | Not Available last-selected Backup Current Connection               | Family currently connects to Team Plan, personed action points to deleted models             | Restart App                                        | toolbar/request Back to Current Plan Default Model                       | covered  |
| I29 / MP-S01 | Toggle Family Connections to Save Other Provider Draft              | DeepSeek Drafts and Account programr by Volume API Current connection                        | Switch to Team on Settings Page Plan               | DeepSeek draft and initial request remain unchanged                      | covered  |
| I30 / MP-S02 | Organisation Plan Keep Other Provider Draft                         | DeepSeek Draft and Team Plan Current connection                                              | Select the same again, Team Plan                   | DeepSeek draft and initial request remain unchanged                      | covered  |
| I31 / MP-S03 | Plan Reconciliation preserves a non-first model                     | Current Team Plan Select and Highspeed persisted selection                                   | Actively recheck the current Team Plan             | toolbar/request Continue with Highspeed                                  | covered  |
| I35 / MP-T01 | Turbo off Restart to remain binary                                  | Completely prepared action as Turbo/off                                                      | Restart App                                        | toolbar/draft To Turbo; There are only options for thinking. off/enabled | accepted |
| I36 / MP-T02 | Turbo enabledd restart and start                                    | Completely prepared action as Turbo/enabled                                                  | Restart and Send                                   | toolbar/draft/request All Turbo + available                              | accepted |
| I37 / MP-T03 | Turbo D-Serial Switch                                               | Turbo deferred draft                                                                         | off→enabled→off                                    | Models do not jump across; Options are always binary                     | accepted |
| I38 / MP-T04 | Isolation workspace default late                                    | Turbo deferred draft                                                                         | Toggle waiting for a step-up configuration to sync | Draft capabilities are not contaminated by other models                  | accepted |
| I39 / MP-T05 | GLM-5.2 Cut Turbo Atom Renewal Capability                           | Current GLM-5.2 Draft Tri-state                                                              | Select Turbo                                       | Model and receiving options in one-time contraction to Turbo             | accepted |
| I42 / MP-T06 | Turbo cut GLM-5.2 Discard Source                                    | Current Turbo/enabled                                                                        | Selection GLM-5.2                                  | Use target model default slot, not inherit Turbo/enabled                 | accepted |

## Removed legacy cases

Todo88 Add: All old connection formats were previously deleted as unpublished data, leaving out real user migration. I26/MP-R02 Now verify the new Team selection for restart and then change to the same old identity in the exit window. mode/selectedKey, restart the validation of the actual model is still available, new fields are durable and old fields are reserved only for rollback. API The model does not forge a package, lacks an organization and does not guess the Team identity, which is covered by the SettingService test; Its joint conduct, coordinated with the initiation of the account, still requires separate acceptance and inspection. Below I32–I34 The removal record is a historical background and is not the basis for the continued rejection of the old data.

Delete only I32-I34. They verify unpublished old `mode/selectedKey` Storage migration, not the current structured family security product behaviour:

- I32: Old api-key Mode Fixing Old Coding Plan selectedKey;
- I33: Old Team Plan selectedKey (a) Migration;
- I34_Other Organiser selectedKey Fix it.

I27-I31 Validates the current connection regression, family switching and model selection recovery, which is formally structured to take place.

## Fixture contract

- (a) Use of stable marker per request; Reply to Usage case-local replay fixture;
- Restart with real Electron reload, main/host/renderer/Agent Rehydrate with disk status;
- Each case at least affirms UI Semencing and True session/request One layer of running-time evidence;
- Desktop continues to use a continuous link, and this group does not include mobile replayable status.

## BR117-F01: Far Built-in The download failed without blocking account connections

- Pending spec:`settings/providers/provider-builtin-refresh-failure.test.ts`.
- Setup: Segregation of local account controls, effective package configuration, valid account processer login, personal package is the initial option; case-local Controls down. HTTP Built-in Address, the downloader actually requested and received 500, which does not cover the product Active.
- Action: Switch to Team by setting the page, return Composer selects the Team model, and then chooses the Start model `GLM-5.3`.
- Assert: Configure Refresh RPC It's not like we're going to be able to do this. Team chooses to retain full organizational/project identity, and is not rolled back; Team/Start Models are still available; Download request does arrive and does not roll back locally after failure.
- This example only proves that desktop-continuous Practical interaction; The shared service single overlays an error classification and does not claim that a mobile phone, a remote workspace or a real-pay model request has been accepted. No external model request, account number responding to local mock.
