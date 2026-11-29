---
name: infinite-canvas-output
description: >
  The design output is delivered in the form of "Infinite Canvas" HTML, with a three-layer architecture:
  The first level of project introduction, the second level of design system, and the third level of design draft.
  When outputting design/prototype/layout/architecture related content, unlimited canvas delivery is used by default.
---

# Infinite Canvas Output Skill

Deliver design output as Infinite Canvas HTML.

**LOCALIZATION RULE**: When instantiating the canvas template, the agent MUST
translate every value in `UI_STRINGS` to the user's conversation language.
Machine fields (element id, class, data-* attributes) remain in English.
The `<html lang>` attribute must match the user's language.

## Three-tier architecture

The canvas is divided into three rows from top to bottom, and each row is created through `addSection()`.

```
┌─────────────────────────────────────────────────────┐
│  Row 1: PROJECT CONTEXT                              │
│ Project name · Positioning · Label · Process · Notes · Free arrangement │
├─────────────────────────────────────────────────────┤
│  Row 2: DESIGN SYSTEM                                │
│ Color palette · Font · Component sample · Free arrangement │
├─────────────────────────────────────────────────────┤
│  Row 3: DESIGN DELIVERABLES                           │
│  [Page A]    [Page B]    [Page C]                     │
│                                                       │
└─────────────────────────────────────────────────────┘
```

---

### Row 1: Project Context (Project Introduction)

This row should let people understand at a glance what the project is, who it is for, and what problem it solves.

There is no requirement to stuff all the cards. You can freely mix the following element types:

- **Big Title**: The project name is laid directly on the canvas. It is large and has a sense of presence. There is no need to put it in a card.
- **Description text**: One sentence positioning and core value of the project, placed together with the title, naturally typesetting
- **tag**: core keywords are presented in tags (such as "5 core interfaces", "AI novice students", "gamification"), scattered below the title
- **Flowchart/Link Diagram**: core user process and information architecture, expressed in simple diagrams, no need for card wrapping
- **Cards**: Only use cards for content that requires structured display (such as user portraits, competitive product comparisons, demand lists)

The layout is free. The big title + description can occupy a large area, the labels are arranged in a nearby area, and the overall alignment relationship is reasonable, and the flow chart is placed below or on the right side. What we are pursuing is the feeling of designing a billboard, not a table.

Agent independently decides which elements to use and how to arrange them based on the actual situation of the project. The only hard requirement is to clearly answer three core questions.

### Row 2: Design System

Demonstrate the visual specifications used in this design. **All content must be wrapped within the `addDesignSystemCard` card** and must not be scattered on the canvas.

**Must be displayed (one card each)**:
- **Color Swatch Card**: Use `addColorSwatch` to generate color blocks, and wrap the outer layer with `addDesignSystemCard`
- **Font typesetting card**: Use `addTypeSample` to generate a font size ladder, and wrap the outer layer with `addDesignSystemCard`
- **Component sample card**: core components such as buttons, input boxes, cards, etc., wrapped with `addDesignSystemCard`

Optional extensions (also wrapped in cards):
- Spacing/grid annotation cards
- Interaction status enumeration card
- Icon style description card

**Layout**: 3–4 cards arranged horizontally, sharing the same Y starting value, 20–40px apart. The visual tone description text can be placed alone above the card.

All tokens must come from DESIGN.md of `used_design_system` and cannot be made up from memory. The dimensions used by the project are displayed, and the dimensions that are not used are not counted.

### Row 3: Design Deliverables (design draft)

Arrange all pages by interactive links from left to right. This is the core deliverable.

- The page is arranged from left to right according to the user's actual operation process

### Figma Editability

The page design draft for Row 3 must:
- No canvas special effects are used inside the page (no glow, no blurred background, no gradient overlay)
- Do not use emoji as icons, avatars or product image placeholders inside the page - use SVG linear icons or CSS graphics
- Maintain a clean rectangular structure for easy import into Figma after taking screenshots
- Use standard resolutions for page sizes (e.g. 375x812, 390x844, etc.)
- Do not overlay canvas UI on the page

---

## Workflow

1. Read requirements → extract project background, users, and functional requirements
2. Define design system → color palette, fonts, spacing, components
3. Plan page interactive links → sort order + jump relationship
4. Read template → `assets/infinite-canvas-template.html`
5. Generate HTML → populate content according to three-layer architecture
6. Adjust the initial view → you can see the complete content of Row 1 on the first screen

## Template API

### `addSection(rowY, label)`
Creates a row of title labels (such as "01 · PROJECT CONTEXT") and returns the row's Y base value.

### `addTitle(x, y, text, options)`
Create large title text on the canvas. `options` supports fontSize, fontWeight, color. Used for text such as the item name of Row 1 that does not require card wrapping.

### `addText(x, y, text, options)`
Create body paragraphs on canvas. Used for freely arranged text content such as project descriptions and positioning instructions.

### `addTag(x, y, label, options)`
Create a label element. Used for keywords, feature annotations, etc. Color and style can be set.

### `addContextCard(x, y, w, h, title, content)`
Create project background cards. `content` supports HTML. Used for content that requires structured presentation.

### `addDesignSystemCard(x, y, w, h, type, data)`
Create design system cards. `type` supports: `color` / `typography` / `spacing` / `components` / `custom`.

### `addColorSwatch(x, y, colors)`
Create a matrix of color patches. `colors` is a color array, each item contains name, hex, and token. No card wrapping required.

### `addTypeSample(x, y, samples)`
Create a display of font samples. `samples` is a font size ladder array, which directly renders the real font effect.

### `addPage(x, y, w, h, label, htmlContent)`
Create a page design draft for Row 3. `htmlContent` is the complete HTML inside the page.

### `addNote(x, y, tag, text)`
Create notes (helpful instructions, design inspiration, things to confirm).

### `addDiagram(x, y, w, h, htmlContent)`
Create flowcharts/link diagrams. `htmlContent` is the chart content. Used for user flows, information architecture, etc.

---

## Layout auxiliary function (anti-overlap)

**All element positioning must use the following functions, and hard-coded Y coordinates to guess heights are prohibited. **

### `below(el, gap)`
Returns the Y value of element `el` base + `gap` px. Default gap=20. For vertical chain arrangement.

### `rightOf(el, gap)`
Returns the X value of element `el` right + `gap` px. Default gap=20. For horizontal chain arrangement.

### `maxY(els, gap)`
Returns the Y value of the largest base + `gap` px in a set of elements. Default gap=20. Used for cross-row connection - pass in all the elements of a row to get the safe starting Y of the next row.

### `maxX(els, gap)`
Returns the X value of the largest right + `gap` px in a set of elements. Default gap=20.

### Usage specifications

```
❌ Disabled: hard-coded guesses
addTitle(100, 90, 'Title', { fontSize: 52 });
addText(100, 160, 'Description text...'); // 160 is a guess, the title may be higher than expected

✅ Required: Based on actual rendering height
const title = addTitle(100, 90, 'title', { fontSize: 52 });
const desc = addText(100, below(title, 12), 'Description text...');
const cardsY = below(desc, 24);
```

**Core Principles**:
1. The return value of each `add*` call must be saved to a variable
2. Elements in the same row share the same Y value (the Y value is obtained by `below()` of the upper element)
3. For inter-line connection `maxY([All elements in this row], 80)` Get the start of the next line Y
4. For horizontally arranged elements, you can use `rightOf()` to obtain X in a chain, or you can use fixed X (when the width is known)
5. Row spacing is recommended to be 60–100px, and row element spacing is recommended to be 16–32px.

## Typography aesthetics

- **Font selection**:avoid AI Default Featured (Inter/Roboto/Space Grotesk), choose a recognizable font.design-system Except where expressly stated
- **Text layout**: Pay attention to the breathing of line height, character spacing, and paragraph spacing.
- **Background atmosphere**: Don’t use a solid color background, use noise textures/gradient grids/geometric patterns to create an atmosphere
- **Visual hierarchy**: There should be obvious thickness/size contrast between the title and the main text
- **Overall composition**: The elements of the three-layer structure should be arranged in a dense and dense rhythm, not mechanically equidistant. Important elements can be larger and more prominent.

## Element size and text amount

The width and text amount of the canvas element directly affect readability, subject to the following constraints:

| Element type | Minimum width | Recommended width | Text size reference |
|---------|---------|---------|-----------|
| Card (contextCard / dsCard) | 220px | 280–360px | Title 2–8 words, body 20–120 words |
| Note | 200px | 220–300px | Tag 2–4 words, text 15–60 words |
| Text paragraph (text) | 200px | 320–520px | Single paragraph 20–150 words |
| Tag | — | Adaptive | 2–8 words |
| Title | — | Adaptive | 2–20 words |

- Chinese requires at least 10 characters per line to have a good reading rhythm. If the width is less than 200px, the line will break word by word.
- When there is too much text in a card, it is preferable to split it into multiple cards instead of stacking the content in one card.
- It is more important to leave something blank than to fill it up - it is better to have one more card than to fill it up

## Color matching

- Don't invent colors. Define harmonious colors using project brand colors or oklch
- The template defaults to a dark canvas background (neutral gray, saturation = 0), and the light/dark color can be customized inside the page
- `--accent` is used to sort titles and select states

## File naming and version

- App Class (dual delivery):`V{N} {Project name}-infinite canvas.html` + `V{N} {Project name}-Interactive prototype.html`
- Web 类 / Deck 类（单文件）：`V{N} {项目名}.html`
- `{N}` increments from 1, no leading zeros, no decimal places (V1 / V2 / V3)
- Increment the version each iteration without overwriting old files

## Notes

- Single file delivery, no dependence on external libraries
- Use picsum placeholders or user-provided URLs for images
- You can use it by opening it directly in the browser
- Pages and other elements can be dragged freely
