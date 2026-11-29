# Todo 147: Builtin Config simplified and adjusted to default baseline

> state: 2026-10-14 has been implemented and verified F 01 03. The date is 2026-09-15. This article first records user feedback; 2026-10-14 is authorized to implement and submit MR from the latest staging.

## Target

Keeping existing Provider/Model layer and order overlay makes Builtin Config easier to maintain. The user-confirmed closed model set assumes that the default default default baseline is deleted and no longer requires special rules.

The following is a list of the most commonly used names for the name of the country of origin: [Current design](../design-v2/design.md) [Todo 76 is a series of video games and video games.](./todo-76-builtin-provider-config-layering-and-site-rules.md) [The whole idea of the Todo 138 is that the whole idea of the Todo is based on the concept of the general logic.](./todo-138-reasoning-level-ui-and-api-defaults.md)

## Confirmed feedback

### F 01: model matching using simple front and rear couplings

- The Model / Model + API rule is based on a closed set of maintenance models, rather than adding complex boundary rules to infinite unknown models.
- The model rule of the same type can be simplified to `.*deepseek-flash.*` without requiring additional back-end separator grouping.
- The general model rule is before, more specific, and the later variable rule is after; depending on the field overlay coverage variation.
- The sequence is explicitly written by the configuration maintainer, and the analyzer is still executed in array order; not new by length or the most similar model sequence algorithm.
- Normal special characters in the literal must still be correctly translated, such as small points in the model version; not simplification is understood as cancelling all translations.
- The principle only applies to Model/Model + API matching; no loosening of the Site URL and no change in the exact identity matching of the Template/Provider + Model.

```text
General model rule → More specific model rule → More specific variation rule
                  The back layer only covers the field of the explicit declaration
```

### F 02: delete two Model rules specified by the user

The `config/provider/pixcode-builtin.json` is located in `config.modelConfigRules.modelRules`.

1. delete the rule for matching `.*\\[1m\\]`, only settings `properties.contextWindow = 1000000`.
2. delete the rule for matching `.*(?:ox-alpha|glm-x-preview-f|x-preview-f-free).*`, only settings `optionSpecs.maxOutputTokens.max = 128000`.

The delete range is the complete Model rule for the two above. The same name is also used in the Model + API layer for reasoning level and request mapping, and this feedback does not require deleting those rules together, nor does it require deleting template members or user-saved model IDs.

### F 03: Improve the general default context/output baseline

The general Model rule of `modelMatch: ".*"` is amended as follows:

| configurationfield                | Current value | Target value confirmed |
| --------------------------------- | ------------- | ---------------------- |
| `properties.contextWindow`        | `200000`      | `1000000`              |
| `optionSpecs.maxOutputTokens.max` | `32000`       | `128000`               |

- According to the user's decision, these two values are the main default baseline.
- The output here is the maximum outputlimit of Model Config; not new to the policy of the 128000 array for each request defaultput, and not adding another set of request default values.
- Subsequent dedicated models, protocols, sites and personal rules are still covered in the original order; no limit for all models is required to change the declaration to the same number.
- General reasoning levels, media capabilities, and others do not mention the field of maintaining existing semantics.

## Implementing the list

- [x] Continuous adding user feedback to clarify the actual scope of implementation; unconfirmed review recommends not automatically joining implementation.
- [x] Implementation of the corresponding matching principles in pre-sync current design with the default baseline description.
- [x] Pre-complete regression: the general baseline is 1000000 / 128000; the above two rules do not exist; the specific model can still cover the general baseline.
- [x] The sequence and field-by-field inheritance of the variable veriy with different base models; the normal string shortening cannot be asserted.
- [x] Modify configuration and review all affected rule sequences, valid capability and option mapping; retain existing Personal coverage and accurate model identity.
- [x] update relies on the test of the old 200000 / 32000 general baseline; distinguish the unknown model base from the explicit numerical value of the specific model.
- [x] Perform configuration analysis, request mapping tests and check the warehouse requirements; complement interactions veriy according to the actual UI impact.
- [x] The latest version is added to the builtin revision at the time of release, along the existing release link; no revision is made in advance during the feedback phase.

## The border crossing

The book Todo does not automatically accept all the recommendations in the previous review. Keeping the list updated, reasoning about the closest naming, selection top-level policies and other threads must be recorded according to user feedback; not considering the comments being discussed as an enforcement decision.

## Record

- 2026-09-15: Create feedback Todo; record F 01 Loose matching; delete two special Model rules; adjust the general baseline; Only when the document is changed, the configuration remains in the original value. 02 03

## This is the first time that the border is compatible with the

- Builtin revision 31 → 32, producing configuration with testconfigurationsync. Model rule 84 → 82; Model + API, Site, template members and exact identity numbers remain unchanged.
- delete the repeated declaration of inheritable general capacity; the necessary coverage of significantly smaller capacity and middle family rule is retained.
- The GLM-4.7 FlashX is placed behind the Flash; the Messages rule for the GLM-4.6 is maintained for the `(?!v)`, avoiding simplifying the visual model that covers the post-text mapping.
- The old Closelevel Restore was based on the matcher string positioning source, which was simplified to identify both the original matcher and the new matcher; the Restore qualification was still based on the original matcher, without expanding the history naming range, and without writing migration data.
- Historyrequest map fixture only sync matcher The location strings, request map and expectedresult remain unchanged. The unknown mother is now in possession of the family's capability under the relaxed rule that has been confirmed.
- Settings pagecontinue shows inherited capacity, savethinkinglevel cannot be sequentially covered by write Personal capacity. The outputlimit does not change the number of explicit request tokens.

## Verifyrecord(2026-10-14)

- The new regressionconfirm old configuration failure and then modify the configuration; the Provider / Provider Node complete the 52 file, 550 item passed.
- 242 template entry × 3 type API type site × 2 type site, total 1452 parsing combination: no other result difference after the default adjustment required by this specification and the two rule deletions. This list covers the maintenance directory, and does not guarantee any unknown model equivalence.
- The entire warehouse typecheck, lint, architecture check was passed; production/testconfigurationsynccheck was passed.
- The latest staging has been synchronized; Linux desktop `provider-reasoning-fallback.test.ts` is used to display the inherited capacity, confirm the default, and use the explicit common replay fixture and in-case local HTTP services, and save the scarcity, real Model request budget. Windows/macOS, mobile Web and the full range of themes/languages are not implemented.
- Verifyenvironment Note: The full storage typecheck will output to desktop/out, and the desktop packaging product cannot be synchronized; the final interaction verify will perform a re-complete build after typecheck.
