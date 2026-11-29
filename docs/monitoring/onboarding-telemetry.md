# User-led burial point Spec

Date: 2026-09-18. Status: The lead component is connected to the public reporting link, and the real client and the receiving end are subject to manual acceptance.

## Targets and events

Record the entire lead to exposure and end-of-life choices and re-use the public business site link.

| Events         | element_name      | event_region   | event_type | event_text                                                                  |
| -------------- | ----------------- | -------------- | ---------- | --------------------------------------------------------------------------- |
| Guide exposure | onboarding_expose | app.onboarding | expose     | Empty String                                                                |
| Guide over.    | onboarding_end    | app.onboarding | ck         | Localized tags for working on button file or closing entry should be filled |

Bury the table. `event_element` Correspond to existing request fields `element_name`, call parameters as `elementName`, no synonym fields are added. Ending event event event \_text must use the button file that the user sees when clicking, repeats the i18n translation with the button and does not write dead Chinese, English or translation key; Captures with selected snapshots to avoid language switching during the scrambling period leading to inconsistencies in the script. The statistical operation type is based on the fixed English entry_action.

Close the entrance as an icon button, enter_text reuses its type/ aria-label It's... `occupationOnboarding.close` Translation: Currently Chinese is "Quit Guidance" and English is "Exit onboarding". The Esc and the guide shortcuts are active and use the same closed tab, without empty strings or keys.

- The first automatic display, followed by the click " Guide " from the settings, the hand-opening of shortcut keys and the automatic re-examining of the existing rules are all exposed once when the true visibility is guided; Do not limit the first use. Discrepancies are determined, prefilled, re-reduced, switching steps and returns are not repeated. Re-opening after closing is new; Click on the entrance but do not actually show the exposure.
- Page 3 clicks start using or skipping, prefers to save successfully and report to end once at the end of the guide. Captures the selected snapshot when clicking, not a conservative default after saving or a local record inverted selection.
- Save failure is still in the guide and does not report end; Only one successful retest is reported. Local record added failure does not affect events that have successfully ended.
- The current first two pages skipping is just going to the next page, without triggering the end; The skipping single page is empty and the user returns to re-confirm and uses the new answer.
- X / Esc / Lead Shortcuts Actively close the upper right corner to report atend, exit_action as close, with selected snapshots and steps at the time of closing; Keeps the existing semantics that exit directly without saving, writing, not marking. Launch the report before exit, without waiting for the network. Close application, crash, or unmount non-user operations without forging close.
- The same guide produces at most one end, start / skip / close shared end to weight; The existing act that disables the closure is maintained. The difference between exposure and closure indicates that a sample of the closure event was not received successfully, and may include an abnormal interruption or failure to report.
- The site failure must not block the guide or configuration to preserve, follow the public upload retest strategy and do not repeat the new business layer.

```text
Bootstrap actual display -> expose (once)
    -> Work Direction -> UI Mode -> Work Assistant Preferences
         Skip ----> Next page |
                        start/skip: Capture selection snapshot
                               |
                         settings save
                      Failure / \ Success
                    Stay at boot end (once)
                                       ->Original end process
Any page X / Esc / boot shortcut key to close
    -> Capture existing selection + current step
    -> end(close, once, without waiting for the network) -> Exit directly without saving configuration or records
```

## event_extra_detail

Exposure event uses an empty object. End events consist of the following fields:

| Fields                                 | Logical take value    | Meaning                                                                                   |
| -------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------- |
| work_direction                         | List of Tables / Null | The current work orientation of the page has been displayed; Skipped and Unreelected nult |
| ui_mode                                | work / code / null    | Office / programming; Unshowed or Skipped and Unselected nuld                             |
| proactive_task_recommendations_enabled | boolean / null        | Active job recommendation tick, only in office mode                                       |
| workspace_memory_enabled               | boolean / null        | Workspace Memory Checking State                                                           |
| claude_code_history_migration_selected | boolean / null        | Move session data tick status, does not mean migration is complete                        |
| exit_action                            | start / skip / close  | End the entrance.                                                                         |
| exit_step                              | 1 / 2 / 3             | End of page; Start / sskip is 3, close as any page                                        |

Mode only emigrates the boundary of the burial point: internal `office -> work`,`coding -> code`; Do not change the pattern in settings, store or record.

Preference field: Show and tick the true, show but not false, not nul. When programming mode or skipping mode page leads to the hidden recommendation option, the recommended field is nuld and cannot be counted as active closure. The default or prefilling tick is also included in the end state and does not indicate a voluntary selection. Page 3 click skp still uploads the status of the three options at that time, does not leave them blank and does not mean that they have been applied.

Closes the current selection and does not require the next step of the current page: for example, closes after the first page, uploads the default/prefill or manual selection already shown on the current page, mode and three preferred fields are nulla; The second page closes to upload the direction of the work and the current pattern, and the unshowable preferences are null. The page returned after the visit retains this selection and cannot be inferred from which pages were displayed on the basis of the exit_step only. Returning a modified mode should invalidate old preferences that are inconsistent with the new model, without displaying the confirmed preferences under the new mode. These are snapshots selected and do not mean that they were saved or enabled successfully.

** Transmission format**: existing `TelemetryEventPayload.eventExtraDetail` Yes. `Record<string, string>`. Reuse this interface with values coded as strings: Boolean as `"true"` / `"false"` empty value `"null"`, page numbering `"1"` / `"2"` / `"3"`. Do not leave blank fields, do not pass JS undefined, and do not double the whole object JSON Serialization. The above-mentioned logical types are used to explain meaning; Actual queries are compared by string. The future introduction of original Bull/nul will require an overall assessment and upgrading of the public interface and cannot be converted only by the mandatory type of event.

### Working Direction Map

| Chinese Language                           | Internal access | work_direction                                 |
| ------------------------------------------ | --------------- | ---------------------------------------------- |
| Software development/data/AI               | developer       | software_data_ai                               |
| Entrepreneurship/freedom of profession/OPC | independent     | entrepreneurship_freelance_opc                 |
| Test/transport/security                    | infrastructure  | qa_operations_security                         |
| Products/projects/solutions                | product         | product_project_solutions                      |
| UI/UX/Visual design                        | design          | ui_ux_visual_design                            |
| Students/teachers/scientific research      | student         | education_research                             |
| Finance/finance/consultation               | finance         | finance_accounting_consulting                  |
| From media/content creation                | creator         | media_content_creation                         |
| Operating/electrician/customer services    | operations      | business_operations_ecommerce_customer_service |
| Marketing/branding/public relations        | marketing       | marketing_brand_pr                             |
| Legal/administrative/human resources       | legal           | legal_administration_hr                        |
| Other occupations                          | other           | other                                          |

No internal job count changes. This does not change the number of articles reported. Others only express an explicit choice of another occupation, which cannot be a substitute for failure to respond.

## Public identity fields and links

Both events must be carried through the public floor. `user_id`,`device_mid`, do not put in events_extra_detail.

- uuser_id: Follow the current account number loading on the public level; Use an empty string when you do not have an account identity, without forging a user ID, without replacing it with a device ID. The achievement and acceptance must check that the login user request contains a true account number ID and that the field remains anonymous.
- Davice_mid: reuse telemetry-state Public equipment markings for medium- and long-lasting `ensureTelemetryDeviceMid` Provision; Do not generate a guide-specific ID, do not reuse an event_id or change it. `platform.getDeviceId()`. Local onboarding-record in a document deviceMid The source should not be mixed with the public burial site equipment, unlike the identification.
- Each event uses public events ID and context, and no independent reporting interfaces are added.

```text
OccupationOnboarding
  -> reportAppTelemetryEvent / usePlatform
  -> IPlatformService.reportTelemetryEvent
  -> Desktop public TelemetryCore
       + current user_id
       + persistent device_mid
  -> Existing event/report request
```

Example requested (only relevant fields, identity is placeholder):

```json
{
  "element_name": "onboarding_end",
  "event_region": "app.onboarding",
  "event_type": "ck",
  "event_text": "Get started",
  "user_id": "<current-user-id>",
  "device_mid": "<shared-telemetry-device-id>",
  "event_extra_detail": {
    "work_direction": "product_project_solutions",
    "ui_mode": "work",
    "proactive_task_recommendations_enabled": "true",
    "workspace_memory_enabled": "true",
    "claude_code_history_migration_selected": "false",
    "exit_action": "start",
    "exit_step": "3"
  }
}
```

## Border with local records and multiple ends

Continue to follow the skip semantics of local record [Lead Record](../onboarding-record-spec.md): Page preference skips the nulla, settings down the conservative default. This event records the choice that the user sees at the end of the event, which is not for the same purpose and cannot directly upload record instead of the event. Not available for current period uploadState Upload queue.

UI calls through the existing platform in abstracto. Web/Cell phone follows its own adapter capability, does not directly access desktop Bridge or new Host/runtime; Do not change desktop continuous or mobile replayable stream. Layout, interaction, themes, internationalization and Windows/macOS/Linux Configure behaviour to remain as it is.

## Order of achievement and acceptance

The following scenery tests are prepared, the event is accessed, and validation is requested when running:

1. 12 complete occupational maps; office/coding Map work/code; Skips the single page transfer string nulla, other occupation is the other.
2. Three switches in the working mode support the ticking/cancellation, respectively; code mode recommended nuld; Hides options after mode switching without leaking the old value.
3. Start and page 3 keep a snapshot of the click; Skip does not trigger migration, and ticking migration does not represent a successful migration.
4. The first automatic display and setting/fast-key openings generate exposure; The first two pages of sskip, return, repeat do not result in closure or repeat exposure; Save failure does not end and retest successfully; Repeated clicks do not repeat the report; The re-opening of the icons has created new exposures.
5. X / Esc / Lead shortcuts are closed, exit_step correctly on each of the three pages; (b) Displayed selection retention, no fields are shown as empty, and no invalid preferences are disclosed after return and remodelling; Do Not Write settings/record, do not trigger migration, do not mark completion. Close application or unmount without forgery Failure to report does not prevent exit.
6. Checking the real public request for both incidents includes user_id, device_mid; Log in to correct account number, anonymously empty user_id; This post is part of our special coverage Global Voices 2011. Logs/packages hide the true identity when presented.
7. Run pnpm typecheck, pnpm lint and related monometry; Validate Desktop work/code, deep-seated themes and mobile phone adapters are not affected. Unable to complete a cross-platform or run-time to validate a clear record, instead of static reading.
8. Start / Skip / close closing event event event_text is not empty and equals the actual text file or close tab when operating (exit guidance / Exiting); Exit_action does not change with language. Switches the language during the stept save do not change the captured events_text.

## Location and return examples

`OccupationOnboarding` (a) The only person who maintains the selected status; `useOnboardingTelemetry` Only playout effect records the steps actually displayed, the current pattern and the end of the same period to remove the weight and not perpetuate the second answer. Freezing of snapshots before saving access, sending end after success of settings; Close directly. After completion, steps will be reset to avoid reopening with the last display.

| Example | Settings and Operations                                       | The assertion.                                                                                                  | Automation position                      |
| ------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| ONBT-01 | First automatic/manual opening, StrictMode, cut pages, reopen | One exposure at a time, no exposure shown.                                                                      | UI occupationOnboardingTelemetry.test.ts |
| ONBT-02 | After three steps, start/skip Save failed to retry            | After success, end, the answer and language of the click remain, and the desire to move is not equal to success | Ibid.                                    |
| ONBT-03 | Close any page, return to change mode before closing          | close with the correct page number, unshowed/inactivated preferences empty, not saved                           | Ibid.                                    |
| ONBT-04 | Public Core Report an anonymous/logged-in incident            | Top Level user_id/device_mid Reconstructed Core Device Marks Consistent                                         | services telemetryService.test.ts        |
| ONBT-05 | The desktop is actually being reopened. close/start/skip      | Actual request and receiving-end events, identity and field integrity                                           | User Manual Authentication               |

This time, we're not going to be able to do as the user asks. E2E (a) Test the authentication code using the interactive component test and the public Core request body for the acceptance item; The true client and the production recipient are manually validated by the user and have not yet been accepted. Web/Mobile phones continued to reuse the capability of the original platform adapter and no additional independent uploads were added.
