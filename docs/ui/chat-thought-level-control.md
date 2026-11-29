# Chat Thought Level Control

## Objective

The thought level control of the chat input box toolbar needs to display the current thought ladder to enable users to know the current slot without opening the extra layer.

## Current Achieved

- `packages/ui/src/chat-input-toolbar/ThoughtLevelCycleControl.tsx`
  - The control defaults to use a self menu interactively and click to expand the current model-supported thought level list.
  - used click loop to interactive reserve as `interactionMode="cycle"` Parameters, which facilitate the restoration of scenes that require faster switching.
  - The trigger displays the brain icon, the current stairwell and the vertical stairwell; The file is from the current `thought_level` Localized display name for option.
  - Use a light vertical scrolling effect for the current stairlock case switch; Direct static replacement when system opens reducated motion.
  - The desktop width displays the current stairwell case; A narrow screen following the toolbar `labelVisibilityClassName` Put the text away, make sure the cell phone doesn't squeeze the input box.
  - The vertical steps are only at the top of the table `sm` Present. `xl` Show: less than `sm` , with a super-shrink width to hide the progress bar, with only brain icons; Achieved `xl` The post-progress bar is hidden with the current stairwell case.
  - V4 Composer is less than `xl` The narrow width hides the drop-down arrow, but retains the brain icon and the rule of the above-mentioned steps; Keep zooming in. `sm` Here you go, the trigger shrinks to square icon buttons. Achieved `xl` Restore arrow after.
  - Tooltip will be shown in the button toggle depending on whether the current stairwell is shown: the functional name is shown when the script is visible, and the English is the `Thought Level`, in Chinese, "the level of reflection"; The title of the file is changed to the current stairwell case when the file is closed because the input frame is narrower.
  - Default click to expand the selfclimatic menu; Restore `cycle` mode, click on the loop-to-stair ladder only, and do not eject the tooltip.
  - `Ctrl+T` Always keep the quick-to-speech semantics and go directly to the next thought level in the current display order, without opening the self-element menu.
  - `aria-label` Continues to use the current stairwell to facilitate the reading of the screen directly to the current value.

## Serials and sequences (Todo153)

Model configuration provides optional slots and their sequences. Controls are shown only in projectives, not reordered by value or name; Drop-down menu, click loop and `Ctrl+T` Use the same configuration order to loop the last entry to the first entry. Configures to lower-to-high declaration minimal before low, ultra after max; Switching is semantic and does not fix the insertion between height and height.

| Original value                                                     | Chinese       | English    |
| ------------------------------------------------------------------ | ------------- | ---------- |
| disabled / false / no / none / nothink / no-think / no_think / off | Close         | Off        |
| enable / enabled / on / true                                       | Open          | On         |
| minimal                                                            | Extremely Low | Minimal    |
| low                                                                | Low           | Low        |
| medium                                                             | Medium        | Medium     |
| high                                                               | High          | High       |
| xhigh / extra-high / extra_high                                    | Very high.    | Extra high |
| max                                                                | Highest       | Max        |
| ultra                                                              | Extreme.      | Ultra      |

The text matches the value of the first blank space and lowercases. Select to leave the original value with the same name as the original value. extra-high/extra_high is to retain aliases without adding other spellings.

light, shallow, balanced, default, normal, standard, deep, maximum, very-high, very_high unset and display the name provided by the source as other unknown values, still optional. Do not automatically add a slot or rewrite the configuration without guessing strength by name or closing.

The stairbar only treats closed class value as zero intensity; The non-closing item is increasing at its location in the configuration of the Central Africa closed item sequence. Even if the closure item is not first, no deduction is made for the rear closure item to show zero progress by mistake. Unselected/failed values maintain zero progress and no position; A single file is valid for the selection of read-only.

The acceptance covers the Chinese English script, the retreat of an unknown name, the submission of original values, the custom order, the menu/keyboard/touch/cycling consistency, the steps and the empty/failed/single boundary. (b) Desktop and cell size, deep subject, use common controls; Automatically, Subagent repeats the same rule.

## Compatible borders

- Todo153 Adjust the UI display and remove the front-end names in order and keep the order of origin; No change. currentValue Writing, workingspace default thinking level, requesting parameter mapping or task realtime link.
- The desktop and Web end share the same React components; The end of the cell phone is only affected by the invisible response text and does not change the semantic remote replayable.
- `Ctrl+T` Avoids the default self-cover interactive overlay shortcut switch without relying on the trigger click.
