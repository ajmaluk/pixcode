# Todo 119:connectiontestrestore green success feedback, using the name of the provider

> 2026-09-11 implementation, local review, single-measurement and shared browser veriy pass; the entire batch is finally accepted and pushed for execution, without real mobile shared-host/pro modulation.

## The root cause is confirmed.

- The success banner used green text, light green background and green borders. `31231492a8` will change the success style of the shared Provider feedback to a neutral color, retaining only the green dot icon; subsequent `aa0d7970cd` adds close × without changing the color. The two changes cannot be confused for the same reason.
- The connectionontest of `ProviderFormControls.tsx` is running, successes, returns failures and exception branches are being directly fed into `provider: providerId` without the provider display name; not the normal substrate after the missing name.

## Changes have been decided

1. Connectiontestsuccessrestore Green Feedback: green text, light green background, green border, and color with repeated projectsemantics. Keeping close × ̄existing automatic disappearance time and retrytestcapability. The failure and the state of the middle not to be re-designed.
2. All connectiontest prompt unified use of the provider display name parsing mechanism: name priority, and return the provider ID when it is missing. Repeat using `getProviderFormLabel` and current View, without changing the name table according to the account type; after renaming, test again should display the new name.
3. The display name is used only for text. request parameters, feedback to re-key, model positioning, configurationsave and log status continue using the Provider ID; model ID remains the same.
4. Reuse shared feedback components, not copy a banner set. The component also contains save, delete and other feedback, and this item cannot be used to modify the existing style of these operations; use the smallest and clearest display input, not according to the text or to re-key to guess the business type, if successful performance is to be distinguished.
5. Test Prompt, signature, authentication, model analysis, Provider drafts submitted and requested are not modified. Other banner issues not yet confirmed are not included.

```text
clickconnectiontest
  ├─ Provider ID / Model ID → The first is the testrequest and the feedback positioning.
  └─ Provider Name of display      → In the process / success / Failure prompt
                                  └─ Success: Green Feedback + close ×
```

## Acceptance and Review

- [ ] Pre-test: the semantics color of the success banner, the column icon is present at the same time as the closebutton; failure/ feedback and automatic disappearance; close behavior is normal.
- [ ] Custom name, account provider name, missing name, return, rename, test again, all correct; cover success, return failure and exception branches, and the request still carries the original ID.
- [ ] update share interaction E 2 E, compatible with desktop and mobile Web, Chinese English, bright and dark themes, long name switching and close button clickable; not extended to full product regression.
- [ ] The confirmsave, delete and other shared banners are not colored; the timing of the save configuration before the connectiontest is unchanged.
- [ ] The batch is tested, typecheck, lint and architecture checked; the full review is done after Todo recordsverify the evidence and untested limits, and the marking is completed.

## Implementation and review

- Use the getProviderFormLabel to insert the name along the card→modellist→test line; four result documents use the name to re-key,modelrequest the parameter remains the original ID. The lack of a bottom has been known to remain unchanged.
- New successEmphasis shows input, connectiontestsuccess is open; save/delete is still neutral style. Close and the timer are not rewritten.
- Five failures were red; the Todo 124, Hook and the service test run alongside the 74 were passed, success covered, error returned, exception dropped, name returned, and test-backed, empty name returned and actual request status. The save neutral style assert is still in place.
- 4 browser verifies through shared account/handcart, 390 in Chinese light and 1200 in English dark, verifies green classes with actual opaque background, name, close action and deleteretry. The real phone/Pro is untested, not to mention the entire end has been accepted.
- The root typecheck, lint, 0 errors, and the architecture of 0 violations are passed. Each review has no test Prompt/authentication/signature/draft timeline changes; the final batch continues to be delivered for review. 41
