---
name: ai-assistant-mobile-dashboard
description: |
  AI assistant/intelligent housekeeper Dashboard form skeleton similar to **mobile App**. Different from traditional chatbot
  Form - mainly information aggregation card + command panel entrance, dialogue is only one of the underlying capabilities.
  Covered scenarios: personal assistant / AI secretary / smart housekeeper / schedule manager / information aggregation app / Copilot-style assistant.
  When calling this skill, the agent must clone example.html as the starting point (**writing from blank is not allowed**),
  And replace + rewrite the copy according to the design-system token of the current project.
triggers:
  - "ai assistant"
  - "Smart Butler"
  - "personal assistant app"
  - "ai secretary"
  - "copilot app"
  - "Smart dashboard"
  - "Schedule Manager"
  - "Information aggregation app"
od:
  mode: prototype
  platform: mobile
  scenario: ai-assistant
  preview:
    type: html
    entry: example.html
    reload: debounce-100
  design_system:
    requires: true
    sections: [color, typography, layout, components]
    recommended_brands: [raycast, arc, agentic, vercel, linear-app]
  craft:
    requires: [typography, color, anti-ai-slop, accessibility-baseline,
               state-coverage, animation-discipline, laws-of-ux, typography-hierarchy]
  inputs:
    - name: app_name
      type: string
      required: true
    - name: hero_tagline
      type: string
      required: true
    - name: user_locale
      type: enum
      values: [zh-CN, en-US, ja-JP, ...]
      default: zh-CN
    - name: card_categories
      type: enum[]
      values: [calendar, inbox, weather, activity, music, finance,
               commute, news, smart-home, focus-block]
      default: [calendar, inbox, weather, activity]
      min: 3
      max: 6
  parameters:
    - name: density
      type: enum
      values: [compact, comfortable, spacious]
      default: comfortable
    - name: theme
      type: enum
      values: [dark, light, auto]
      default: dark
    - name: accent_intensity
      type: opacity
      default: 1.0
      range: [0.6, 1.0]
  outputs:
    primary: index.html
  capabilities_required:
    - file_write
---

#AI Assistant Mobile Dashboard · Design skeleton

**Agent, strictly follow this process. Skipping is prohibited. Writing from blank space is prohibited. **

## LOCALIZATION RULE

When instantiating this skeleton for a user, the agent MUST write ALL visible copy (headings, labels, body text, placeholder strings) in the user's conversation language. Machine fields (element id, class, data-* attributes, HTML lang attribute) remain in English unless the user's language requires a different lang attribute. The `<html lang>` attribute must match the user's language.

## 1. Read context (required)

按 **`OUTPUT_RULES §三·补`** 执行输出前必读三件套——view skeleton example.html + `审美相关skill/design-systems/<used_design_system>/DESIGN.md` + `od.craft.requires` 数组里所有 craft.md。

For full rules, exceptions, and how to skip declarations, see `OUTPUT_RULES §three·repair`, this document is not repeated.

> ⚠️ **Starting the generation without viewing the three-piece set → is regarded as "taking a shortcut based on memory" → the generation must be aborted and the view process must be re-started**.
> ⚠️ design-system Express specifications and craft When there is a blacklist conflict, press `OUTPUT_RULES §three·repair·repair` arbitration rules → design-system win (see details OUTPUT_RULES).

## 2. Copy the skeleton (required)

- Copy the **entire file** of `example.html` in this directory to the workspace and name it `{app_name}-Dashboard V1.0.html`
- Keep all CSS structures of the `<style>` block unchanged, first change the `:root` token to map to the selected design-system

## 3. Paragraph list (in order)

The skeleton is mandatory to contain the following 6 segments, **less than one segment is not allowed**:

1. **Context Strip** - Top time/scene context (such as "Monday 17:48 · Evening")
2. **Hero Card** - core summary of the day + command panel entrance (⌘K or similar mobile version command bar)
3. **Metric Tiles** - 2-4 double-column cards (such as schedule/inbox/weather/sports)
   - Each tile: label + large number (mono + tabular-nums) + 1 row secondary copy
4. **Recent Threads** - 3-5 information aggregation cards (messages/emails/mentions)
5. **Suggestion / Command Hint** - Smart suggestion card with accent color background (click to execute)
6. **Footer** - minimalist version number + size identification

## 4. Apply design-system (hard constraints)

- all colors token must come from `Aesthetic relatedskill/design-systems/<brand>/DESIGN.md`
- Disable writing hex values ​​from memory
- The accent color is used ≤ 3 times in full screen (hero CTA + a metric number + suggestion card background)
- Don't pile up shadows - if the design-system does not explicitly allow it, do not add box-shadow throughout the process

## 5. Copywriting guidelines (hard constraints)

according to **`DESIGN.md §seven` + `OUTPUT_RULES §seven·repair`**:

- **Must match the language of user query**——Chinese query → Chinese copy (including name/city/card label/footer micro copy)
- When borrowing from English design-system** only borrow visual tokens, not copywriting**
- disable lorem ipsum / "John Doe" / made-up stats (like "10,000+ users")
- The mock data must be authentic and credible - use Chinese names for people's names / real place names for cities / use reasonable time for times

## 6. Apply craft (hard constraints)

8 craft file hard rules pulled by `od.craft.requires`:

- `typography` - `tabular-nums` mandatory / word spacing / line height
- `color` - oklch priority / contrast ≥ 4.5 (dark ≥ 12:1 is a bonus for dashboard)
- `anti-ai-slop` - Disabled list (Inter / Roboto / purple gradient / Bento grid / left border accent / "10,000+" decorative numbers)
- `accessibility-baseline` - touch target ≥ 44pt / focus state / semantic HTML
- `state-coverage` - **dashboard must run**: loading / empty / error three states
- `animation-discipline` - slight entry of the hero card + micro-shock feedback when clicked on the command bar, prohibiting scattered micro-interactions
- `laws-of-ux` - Fitts (key operations put down half the screen) / Hick (the entrance to the command panel is fixed in one place)
- `typography-hierarchy` - mono number + sans title + sans body three-level hierarchy

## 7. Self-check (required, tick each item)

Must go through before delivery:

- [ ] All text content **Truthful + Matches user language** - No lorem / No "John Doe" / No made-up "10,000+"
- [ ] each hex from design-system DESIGN.md
- [ ] Touch target ≥ 44pt / Does not rely on hover / Reachable with one hand
- [ ] accent color full screen ≤ 3 places
- [ ] Top status bar safe area has been reserved (44pt iOS / device corresponding value)
- [ ] tabular-nums numbers with equal width
- [ ] Each section contains `data-od-id="<slug>"`
- [ ] font is not Inter / Roboto / Fraunces / Space Grotesk
- [ ] no purple gradient / mesh gradient / left border accent card / made up decorative numbers

## 8. Write file + MEDIA: + Self-check + Archive

according to `OUTPUT_RULES §three / §Four / §six`:
- Really write `.html` to the workspace, **disable displaying only the path**
- Actively invoke in-end preview through `MEDIA:`
- Run Phase 3 self-test 9 items + DESIGN §12 8 items
- After the delivery is completed, press OUTPUT_RULES §6 to archive (add `[DONE]` mark and change to "Delivered")✅

---

## Notes to skill writers

This skill is a product-level paradigm extracted from the first practical test (the user's first sentence was "make a technologically cool personal assistant app").

structure:

```
ai-assistant-mobile-dashboard/
├── SKILL.md ← This file (command)
└── example.html ← The finished skeleton that can be cloned (including 6 segments + Raycast style token)
```

Key points:
- `od:` frontmatter declares dependencies + inputs + tunable parameters. Agent reads frontmatter and automatically pulls resources according to dependencies.
- The `data-od-id` annotation allows the inline-comment patch mechanism to locate elements for local patching
- design-system is a collaborator, not an override - this skill gives the agent the power to fine-tune according to the brief, but it does not allow the invention of new tokens out of thin air.
- Recommended design-system: raycast (tool sense) / arc (soft future) / agentic (native to AI platform) / vercel (minimalist technology) / linear-app (minimalist purple and black)
