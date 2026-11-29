# Todo 107: Provider settings feedback, activated state and template entry point improved

> state: Complete the implementation of the combined access test and the two-dimensional/theme browserverify. I'm not sure what I'm saying. Implementation/test evidence, cross-border review and real environment restrictions see [Delivery of the batch](./provider-todos-105-113-delivery-review.md). 2026-09-10

## 1. This round is for general review

| Todo                                                  | Scope                                                                                                                     | state                                       |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| [105](./todo-105-account-provider-model-list-trim.md) | The list of personal/team account providers preset remove GLM-5 -Turbo, GLM-5.2                                           | Implemented                                 |
| [106](./todo-106-mcs-capability-rule-correction.md)   | MCS support range Opus 4.8 defaultcapability Start/lock time MCS with native search One URL One site rule                 | Implemented                                 |
| The book Todo                                         | delete feedback, connectontestclosebutton, vertical drag, API Key entry point, Provider enabled with unified state lights | Verify the scope of the delivery and review |

The specific requirements for 105, 106 are documented and not copied here by another set of acceptance lists. 106 is implemented according to [Design V2](../design-v2/design.md)'s new mainstream configuration of, with official priority and no backward third party defaultcapability reduction.

The final product decision on the Todo has been made. If the existing interface in the implementation of the discovery is not capable of supporting or needs to change the confirmed semantics, the specific differences should be listed, without repeated discussion of the established issues.

## 2. Deletemodel feedback must be consistent with the actual operation

The following is a list of the most commonly used methods for deletemodelsuccess. The current `InlineEditableProviderCard.tsx` deletepath uses the save text of `runSaveOperation`.

- Commonly used the existing operating feedback mechanism, but the delete distinction is made by adjusting the middle, success, failure and Chinese language; save operations still use save documents.
- Keeping the target provider/model status, you cannot delete A but display B results.
- The failureretry must retry the original delete operation, not convert it to save, and not affect the other operations.
- Only displaysuccess after delete is indeed successful; keep currententerror with existing retrysemantics when failure occurs.
- The Toast system is not new and is not used to re-create a save transaction.

## 3. Connectiontest prompted closeentry point consistent

- Success, failure and closebutton are all available; Chinese/English unobstructed tags are complete.
- The test does not provide a close fork to avoid mistaken belief that it will cancel the test.
- The time of the original automatic disappearance: success 3.5 seconds, failure 8 seconds, and not automatically disappear during the process.
- Manual close removes only the corresponding prompt; does not cancelrequest, does not affect tests or feedback on other models.
- The replacement behavior of the same test status pending → success / failure and the existing timer cleanup, without introducing a second set of state sources.
- The connection test Prompt, authentication, model selection or request content has not been modified.

## 4. Provider's ranking is limited to vertical trailers

The phenomenon: Drag the Provider line to the right to remove the visible area, and restore it later. The existing tractor is not limited to the horizontal axis, and the navigation container will cut the overflow content.

- Provider navigation still supports up and down sequencing, but drag vision distances are limited to the vertical axis, preventing drag to the right side from being visible.
- Reuse of current drag mechanisms and vertical constraints without cancelling the entire panel overflow or extending the floating layer.
- Preserves existing sortable member ranges, persistence and cancel operations semantics; account groups cannot therefore obtain unauthorized sortable capability.
- Keep the click selection, keyboard arrangement and keyboard event boundaries of input/dialogue; while mobile touch rolls, do not allow the arrangement to swallow the normal vertical roll.
- This is a navigation ranking for Provider, not extended to rewrite modelist drag.

## 5. The pump of the pre-set template is the key to the API Key pump entry point.

The standard API for Intelligent Spectrum/PixCode is split into Coding Plan templates, manual plan key signatures and individual/team access points are assumed by the subsequent [Todo111](./todo-111-account-coding-plan-api-key-and-standard-api-templates.md). The general entry point is valid here; the attribution of the two specific templates with the link selection is set to Todo 111, to avoid continuous misconception with the original two templates.

- Only the preset template provides this entry point; any user who creates a self-contained Provider does not guess the URL.
- The URL of the template declaration is accessible at any time, regardless of whether the API Key has been filled in or not.
- Check current maintained template inventory, fill in the missing items, and clearly cover feedback from Kimi; not just a company that is being repaired and declared complete.
- URL priority: official stable API Key management/createpage → official control panel entry point → official access key description page The key management interface is displayed without the need for anonymity.
- Distinguish between domestic/international stations and different planentry points; no longer use private URLs with users, organizations, projects, tokens or temporary logins.
- Each URL record is officially based on a date of check; don't guess an address to make a fuss. If there is no direct management page to confirm, use the above official entry point and explain it as follows.
- The URL is the only source of the existing template metadata, the UI reads it and opens it through the platform interface, not maintaining another brand address table in the component.
- At the same time, check the display and open behavior of the desktop and mobile Web; this round does not extend account login or Key automatic access processes.

## 6.Restore Provider enabled, and unified state lights

### 6.1 Field boundary with write

- `enabled` belongs to the outer layer of the specific Provider, the same layer as `providerId`, `providerName`, and does not include model configuration or embedded `config`; it is not a general switch for Account Family.
- The user switches to save the Personal Overlay/External Rule of the Provider through the existing settingswrite mechanism; not directly write files or new independent storage along the version conflict, refresh and distribute mechanism.
- Unsettings Provider defaultenable for `enabled`, defined by the configuration/parametric layer uniformity; no UI should fall back automatically, nor should newfield disable all existing Providers.
- The project is not newcompatible to unlaunched error middle configuration using existing external Schema/Overlay semantics.
- The following are the key/address/model configuration functions: close/delete Provider, do not delete Key/address/model configuration, do not disable model, do not unbind plan, do not delete any persistence Model Selection.
- Restarted to retain the original enabled of the models, and re-judged by public analysis as eligible for execution.

### 6.2 Is the only source of judgment

```text
Provider enabled + Configuration integrity + The model is executable + Account Rights/currentconnection facts
                              |
                       Public Resolver
                              |
                   Provider enabled / executable
                              |
            +-----------------+-------------------+
            |                 |                   |
          disable            enable and execute        enable but not execute
           Ashes                 Green                  Yellow
```

- Common API Key access: judging existing configuration integrity and at least one enabled executable model; not adding connectiontestsuccess to the green conditions, nor account rights benefit check.
- Account access: retaining entitled and account execution in public judgment. Current is still valid under the current single-connection architecture, without the Todo implementation of the Todo 101 Multi-connection Draft.
- UI only maps public results in color, and no longer uses Key, Plan Rights or Model lists to make a second set of judgments.
- The account group circle takes the currentconnection as the public result of the respective Provider and no longer qualifies the plan menu `statusActive` as executable.
- Green indicates that configuration and existing accounts meet the default, which does not guarantee that remote will never fail; yellow does not mean that the plan must not have been opened and that there is no specific reason for failure.
- Full checknew enabled for candidate lists, registry releases, whether the View of the selection already exists and the final validation to be executed; the selection saved cannot be removed due to temporary non-execution.

### 6.3 Switches display and execute boundaries

- The switch is located in the Provider-level area outside the Provider, not in the switches of a particular model.
- The account group switches control only the currentconnection corresponding Provider and allows the user to see that the currentplan is controlled; unconnected close the entire account provider/PixCode family.
- disable affects subsequent execution eligibility and executable modelrelease; does not recycle already-binding models, does not interrupt already-running tasks, nor is it permissible to replace models.
- The gray/yellow/green text provides accurate or unobstructed descriptions, and cannot be distinguished by color alone; it follows DESIGN.md, covering deep shallow subjects and narrow screens.

## 7. Receiving and executing grain

- [x] Implement current spec before sync; complete the differential test and then change the code. Replicate the original components, facade, resolver, and not create a new parallel chain of judgement.
- [x] The following are the steps to be taken: Delete/savesuccessfailure, Deleteretry identity, Successfailure manual close, Multi-model parallel feedback, Timer cleanup.
- [x] Navigation sequencing: Clear horizontal drag is still visible, the longitudinal sequencing can be saved, canceled unwritten, and keyboard and touch scrolling is non-reversible.
- [x] Link Template: Existing templates are shown one by one, with/without Key, self-built Provider does not guess the link, domestic/international address correct.
- [x] Provider: missing enabled, explicitly disable, configuration incomplete, no executable model, API Key ready, Account with/without benefits, non-current account, settings page consistent with public execution result.
- [x] disable reenable does not lose Key/modelstate/saveselection; currentplan is isolated from other plan switches; the task is already running and is not interrupted.
- [x] The UI is complemented by the corresponding E 2 E, with desktop/mobile Web, deep-thinking themes, and Chinese English. Check that the Host/Worker existingsync is complete and does not override the sync architecture.
- [x] Significant batch acceptance by feedback and drag, template entry point, Provider activation, sharing typecheck, lint, related single measurements and necessary desktop verification, without running a full regression every time a small change is made.
- [x] The entire batch of reviews has decided on the requirements, write boundaries and the Provider/Selection abstract; the real environment does not verify the part of the authentication, not the completion of the completed work with a pencil record.

## 8: Excluded/Prompted

- **Banner cutting**: The user has requested to ignore, not to close the Todo prefix; [Pro survey record](./investigation-provider-feedback-clipping-20260910.md) is still unrepeated for the blur, root unconfirmed, and cannot manually attempt to change the blur, layer or cut pattern and declare a fix.
- **The full access button still requires approval\*\*\*\***, but when the button is clicked create button gray\*\*: the user clearly ignores, does not include the survey or implementation of this round.
- No plan switching semantics, no implementation of multiple account providers, no cleaning up of real user data, no automatic release or push.
