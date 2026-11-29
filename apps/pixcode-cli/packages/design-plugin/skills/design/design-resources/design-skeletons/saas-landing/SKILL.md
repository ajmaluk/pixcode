---
name: saas-landing
description: |
  Single-page SaaS landing page skeleton, including hero / features / social proof / pricing / footer-CTA / footer six-section style.
  When calling this skill, the agent must clone example.html as the starting point (**writing from blank is not allowed**) and press the current project's
  DESIGN.md visual specification replacement token + rewrite copywriting.
  Trigger keywords: SaaS landing page/marketing page/product official website/landing page.
triggers:
  - "saas landing page"
  - "Marketing Page"
  - "Product official website"
  - "landing page"
  - "marketing page"
od:
  mode: prototype
  platform: desktop
  scenario: marketing
  preview:
    type: html
    entry: example.html
    reload: debounce-100
  design_system:
    requires: true
    sections: [color, typography, layout, components]
  craft:
    requires: [typography, color, anti-ai-slop, laws-of-ux]
  inputs:
    - name: product_name
      type: string
      required: true
    - name: tagline
      type: string
      required: true
    - name: has_pricing
      type: boolean
      default: true
    - name: proof_count
      type: integer
      default: 4
      min: 0
      max: 6
  parameters:
    - name: hero_density
      type: spacing
      default: 96
      range: [48, 200]
    - name: accent_strength
      type: opacity
      default: 1.0
      range: [0.5, 1.0]
  outputs:
    primary: index.html
  capabilities_required:
    - file_write
---
<!-- Modified by PixCode: rewritten as a Chinese six-section skeleton. Derived from open-design 0.7.0 (Apache-2.0); see design-resources/NOTICE.md. -->

# SaaS Landing Skill · Single-page landing page skeleton

**Agent, strictly follow this process. Skipping is prohibited. **

## 1. Read context (required)

Before you start:
- Read `DESIGN.md` of the current workspace. If ** is lacking, stop and ask for it, don't force it **.
- Extract color swatches, fonts, layout principles, and component style tokens.
- Pay attention to the **"Agent Prompt Guide"** section of DESIGN.md - if it conflicts with this skill command, **DESIGN.md shall prevail**.

## 2. Copy the skeleton (required)

- Put the files in this directory `example.html` **Whole file copy**Go to the workspace and name it `{Project name}.html`
- **Rewriting from blank HTML is prohibited** - Skeleton already includes 6-segment structure, token variable, `data-od-id` anchor, responsive breakpoints
- Keep all CSS in the `<style>` block unchanged after copying, first change the CSS variables in `:root` to map to DESIGN.md

## 3. Paragraph list (in order)

The skeleton is mandatory to contain the following 6 segments, and **at least one segment is not allowed**:

1. **Hero** — logo / main title (tagline input) / subtitle 1-2 sentences / main CTA / secondary CTA
   - Main title font size `clamp(44px, 6vw, 76px)`, line height `1.05`, character spacing `-0.02em`
   -Hero section top and bottom padding uses `hero_density` parameter (default 96px)
2. **Features** — 3-6 feature cards
   - Each: number (mono font) / title / 1-2 sentences body
   - **Must have content differences** - 3 perfectly symmetrical cards are prohibited
3. **Social proof** — `proof_count` logos or reviews
   - If `proof_count = 0` skip this section
   - **No fabrication** decorative stats such as "10,000+ happy customers" are allowed
4. **Pricing** — 2-3 levels (only if `has_pricing = true`)
   - Mid-range mark "Recommended", with accent color border
   - Each level: name / price / 4-6 feature list
5. **Footer CTA** — The ultimate call to action on a large accent color background
6. **Footer** — Minimalist copyright + link

## 4. Apply DESIGN.md (hard constraints)

- **All colors must come from DESIGN.md tokens**, hex must not be invented out of thin air
- Font: display font is used for hero / pricing title, body font is used for others
- Accent color** used for the entire page ≤ 3 times** (hero CTA + pricing recommended file border + footer CTA entire section)
- Don't pile up shadows - if DESIGN.md does not explicitly allow it, do not add box-shadow throughout the process

## 5. Call craft (hard constraints)

4 craft files pulled by `od.craft.requires`:
- `typography` - word spacing, line height, tabular-nums
- `color` —— oklch priority, no color, contrast ≥ 4.5
- `anti-ai-slop` - **Banned list**: Inter / Roboto / Fraunces / Purple gradient / Bento grid / Left border accent / Lorem ipsum / "John Doe" "100% uptime" made-up numbers
- `laws-of-ux` - Fitts / Hick / Miller / Error Recovery

## 6. Self-check (required, tick each item)

Confirm before delivery:
- [ ] All text content is **authentic and trustworthy**, no lorem ipsum, no "John Doe", no made-up "10,000+" stats
- [ ] Each hex value can be found in DESIGN.md tokens.
- [ ] Responsive: 1440 / 768 / 375 Three breakpoint mental arithmetic preview passed
- [ ] accent color used ≤ 3 times throughout the page
- [ ] Each core element with `data-od-id="<slug>"` annotation (hero / features / pricing / footer, etc.)
- [ ] font is not Inter / Roboto / Fraunces / Space Grotesk
- [ ] No purple gradient / mesh gradient / left border accent card
- [ ] Each piece of fake data must have at least 5 fields (pricing card must have at least 4 features)

## 7. Write file

Output only**single self-contained** `{Project name}.html`:
- All CSS inline in the `<style>` block of `<head>`
- Font source Google Fonts CDN (including system-ui fallback)
- No external JS
- Semantic HTML: `<header>` / `<main>` / `<section>` / `<footer>`

**Disabled** Generating separate .css/.js files/README.

---

## Notes to skill writers

This skill is the simplest but complete paradigm. structure:

```
saas-landing/
├── SKILL.md ← This file (command)
└── example.html ← Reproducible finished skeleton (300+ lines)
```

Key points:
- `od:` frontmatter block declares three-axis dependencies (design-system/craft) + tunable parameters + required inputs. Agent reads this block and automatically pulls other resources according to dependencies.
- The `data-od-id` annotation allows the front-end comment mode to locate elements for local patching
- DESIGN.md is a collaborator, not an overlay - this skill gives the agent the power to fine-tune according to the brief, but does not allow the invention of new tokens out of thin air.
