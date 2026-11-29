# Todo 153:thinkinglevel shows mapping and configuration in order

> state: Local single measurement has been performed and completed, browser interaction with visualverify; not pushed. The full native/mobile remote control link is not running again. The first is the "City of the Dead". 2026-09-16 user authorization implementation: modification of the shared UI controls and Chinese-English text; model configuration and request parameters remain the same. 2026-09-16

## Target and scope

The Unified Thinking Level, a Chinese-English text, distinguishes minimal from low, ultra, remove, and lack a clear contract for the front end of the compulsory classification. The menu and the loop switches respect the order of the model configuration declaration, and no longer assume the intensity by name.

The following is a list of the most commonly used names for the name of the country of origin: This article covers the old display map and front-end order agreements; not reopen Model Config, defaultselection and request map decisions. [Thinking Level Control Specs](../../../ui/chat-thought-level-control.md) [The format of the video is Todo 66 option](./todo-66-option-map-variable-naming-and-display-formatting.md) [The whole idea of the Todo 138 is that the whole idea of the Todo is based on the concept of the general logic.](./todo-138-reasoning-level-ui-and-api-defaults.md)

## Confirmed display mapping

| Primary value                                                               | Chinese       | English    |
| --------------------------------------------------------------------------- | ------------- | ---------- |
| `disabled`, `false`, `no`, `none`, `nothink`, `no-think`, `no_think`, `off` | close         | Off        |
| `enable`, `enabled`, `on`, `true`                                           | Open up       | On         |
| `minimal`                                                                   | Very low      | Minimal    |
| `low`                                                                       | Low           | Low        |
| `medium`                                                                    | In the middle | Medium     |
| `high`                                                                      | High          | High       |
| `xhigh`, `extra-high`, `extra_high`                                         | Very high     | Extra high |
| `max`                                                                       | The greatest. | Max        |
| `ultra`                                                                     | The extreme   | Ultra      |

- The non-thinking / No thinking array is unified into the non-close / Off array; only unified, non-merge, delete or rewrite the original option value.
- Minimal is shown independently as low/minimal, no longer the same name as low.
- `extra-high` `extra_high` already exists and was ultimately decided to keep; this article does not change the spelling of the name.
- When matching a text case, retain existing end-to-end spaces, and minimize the write behavior; select, save, and submit still use the original value.
- Ultra only adds support, not automatically adding this level to the model, and not assuming all interfaces accept the original `ultra`.

## Cancel Fixed Classification with Unknown Returns

cancel the following value in the front end of the fixed document mapping with the name inference sequence:

`light`, `shallow`, `balanced`, `default`, `normal`, `standard`, `deep`, `maximum`, `very-high`, `very_high`.

These values can still exist as legitimate customlevels; the `entry.name` provided by the display source, retains the existing general return path. The unknown value is treated in the same way, except for the option, which does not replace it with the nearest known level. In particular, default is no longer interpreted as medium.

## Order and boundaries of interaction

- The level array in the model configuration is the order source; the front end keeps the received option order, without creating a rank table of the name, and not according to the `entry.name` guess rank.
- configuration should be from low to high declaration: close, very low, low, medium, high, very high, maximum, extreme; that is, minimal before low, ultra after max. The agreement is not a front-end rearrangement algorithm, nor is it a rewrite of existing configuration in batch.
- The opening of the valve is a function of switching semantics; the two-tier model is configuration-based with the display valve closed → opening valve, no longer fixed between the valve and the valve.
- Download menu, button loop and `Ctrl+T` use the same source order, and return to the first item at the end; currentselection is not changed due to the name change being displayed.
- The ladder bar is expressed in relative position in the order of actual option; the close class is zero intensity. There are rules for keeping undecided/invalid positions with zero progress, single file valid selection read only, illegal values not to be submitted, etc.
- The desktop and mobile sharing display contracts, Chinese, deep-shell themes, keyboards and touchscreens are required to be verified; other pagesync for reusable components is effective.

## Research based on compatible boundaries

2026-09-16 verifies CLI, protocol projection, historyymigration, test and external documentation outside of the built-in configuration. The engine is not configured with a built-in pump without the presence of a pump to guide the pump without the use of an external pump.

- `extra-high`, `extra_high` is an existing xhigh variant of the external tool and user configuration, so it retains both; the default is for restoredefault, and cannot be fixed as a middle class interpretation.
- Balanced, Deep, and so on are common in external tools, with actual values typically being medium, high; this only indicates the existence of a vocabulary, and cannot establish a value-equivalent contract for all sources.
- The `packages/shared/src/model-config.ts` project accepts non-empty, non-repeatable arbitrary string levels (i.e. user custom names) and cannot limit the configuration value domain by shortening the display table.
- Ultra in external tools may also contain running order semantics. Ultra-Extreme / Ultra-Extreme is the display of the decision, not running the policyimport PixCode externally, nor changing the request layer `reasoningLevel.map`.
- The remainder of the words cancel mapped, which this round has found are not found sufficient to support a comprehensive mandatory classification; no claims have been made that these words were ever used.

Save saved selection, original value, validation of legality, provider/model identity, default file policy and request parameter mapping. No schema, migration, buildtin revision, running time state or cross-end sync mechanisms are added.

## Implementing entry points and receiving

Main entry point: `packages/ui/src/chat-input-toolbar/thoughtLevelOptions.ts`, `ThoughtLevelCycleControl.tsx`, Chinese English locale; check V 4 composer and other reusable controls page. The following is a list of the most common types of configuration projections: `packages/ui/src/lib/modelThoughtOption.ts` `pixcodeSessionProjection.ts`

- [x] Previously updated existing thinking level control spec, verified session, timing/time-lock task, Subagent, Repo Wiki, and the shared controls callback; new TL-01/02 acceptance entries.
- [x] First add the expected test and then implement it: Chinese-language per-word verification final mapping; minimal and low are different when the text is simultaneously displayed; ultra correct display; all closes are unified as Off/close.
- [x] verify extra-high/extra_high save; cancel the 10 values mapped and other unknown display source names, still selectable, submit original value.
- [x] The verify menu and the loop switching are no longer rearranged with explicit custom order; minimal/low,max/ultra,close/open and loop return are covered.
- [x] The documentation does not change current selection or go back to option.
- [x] The real-world shared controls and the browser interaction of Subagent field cover desktop/touch phone sizes, Middle English and deep-shallow topics; call-side single-pass such as automatictask. The full native and mobile remote link is not restarted, and the browser candidate remains pending and is not automatically forwarded.
- [x] Typecheck, lint, architecturecheck and affected test pass, complete diff review; verify range and environment limits see below.

## Delivery of the boat

- 2026-09-16: Only new Todo and Implementation Index; Product Implementation and Acceptance are not yet implemented.
- 2026-09-16: delete the rank/order function of the front-end name; unified close case, supplemented with minimal/ultra, retaining two extra-high aliases; unknown return source name. The closing judgment reads only the original value, and the ladder bar calculates the location of the non-close item in the source array, avoiding progress error while the close item is inhabited. The unknown string also covers the constructor/**proto**, which is not a mismatched mapping pattern.

## Verifyrecord

- Modified pre-directed test 45 failure, browser real run replicates `minimal` display Low instead of Minimal; modified level/control/confirm equivalent threefile 102 is passed, six call-factor testfile 90 is passed, all of which are 192 items.
- `node --test packages/ui/test/browser/manual-review/pending/thought-level-display.test.mjs`: Eight groups are used to create a real menu, touch, keyboard selection, click hook, click loop and Subagent field. The screenshot and log in the temporary artifact directory `todo153-thought-level-display`, keeping the menu and the post-selection images. 390 1200
- Current Linux uses an existing isolated library and a middle text file, provided by `LD_LIBRARY_PATH`, `FONTCONFIG_FILE`, without modifying the product's operating environment. The veriy problem with the first round of Chinese fixture was fixed, with the locale prop incorrectly used; the keyboard was verified earlier than Radix; the screenshot was taken again after the end of the input animation, the middle text body and the four sizes/themes represented by the image were checked.
- `pnpm typecheck`, `pnpm lint`, `pnpm architecture:check --changed` Passed; the line 47 is warned, 0 error. The format, link and diff check are passed.
- The full Electron, remote control overlays or real providerrequest are not running; these links are not modified. Browser evidence does not imply veriy or formal desktop E 2 E access.
