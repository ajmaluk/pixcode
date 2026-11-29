# The following is a list of all the different types of software that are available for the user: 62

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> The following Desktop graphics E 2 E are not standardized by the Todo 78, and the Todo is no longer separately edited.

> state: completed ((Desktop E 2 E is running again on a machine with a graphical environment due to the lack of Xvfb in the current Linux environment)
>
> The date of the event is 2026-09-02
>
> Pre-set: The first version of the Logo has been completed and the first version of the Logo has been implemented in the Provider Template field. This Todo only covers product issues and automation evidence that have been confirmed in the Review, without changing the status attribution of the Provider, Template, Overlay, Registry or Model Config Rule. 61

## 1. Target

The remaining four categories of closing work after completing Todo 61:

1. All built-in Provider Logo uses square material to replace the ali-cloud horizontal character that is not suitable for the square icon slot;
2. Template createfailure provides clear feedback in the Provider details area;
3. The reasoning level is narrowed down to a tight label.
4. Complementing the real Built-in Template create and brand demonstration interactiveverify.

The wheel remains the only main chain:

```text
Provider Template
├─ nameMap
└─ config: Provider Config Overlay
          |
          v
createPersonalProvider
          |
          v
Personal Provider Config
          |
          v
Effective Provider / Registry
```

Not new Catalog, branded Service, Provider ID product mapping, logo downloaders or secondary error notification systems.

## 2. The square material contract for the logo built in

### 2.1 Hardness requirements

All packaging materials for the `ProviderConfig.logo.type = "builtin"` corresponding to the must meet:

- The material canvas or SVG `viewBox` is square and the width and height are `1:1`;
- use a brand graphic logo that is appropriate for the icon slot, without using a horizontal wordmark that contains the full brand text;
- UI continue through a unified adjective and `object-contain`, without stretching or cutting graphics;
- Priority is given to the official SVG provided by the manufacturer publicly; official transparent PNG is used when no suitable SVG is available;
- The source material is continued on `model-provider-logo-sources.json`;
- The missing or unknown remote logo key still returns to the General Provider icon, without affecting configuration resolution, completeness or execution.

Mechanical validation should cover all built-in materials in the packaging list: PNG check pixel width equal; SVG check square `viewBox` or equivalent square inherent size. It is not possible to verify that the CSS container is square.

### 2.2 Ali Cloud Materials

Current `model-provider-alibaba-model-studio.svg` is the horizontal full character `Alibaba Cloud` of about `183.8 × 22.45`. The square slot of `28 × 28` is actually about `3.4px` in height, which is not in line with the built-in Logo agreement.

The replacement requirements:

- Find and pack official square Aly Yun or Aly Yun's Model Studio brand graphics;
- China and International Template can continue to use the same resource key;
- not self-cut or retouch graphics from horizontal characters;
- The replacement is the PixCode Light and PixCode Dark, both of which are real themes.

The name is kept:

```text
zh-CNAli Jinping in China / Ali Yoon exercises internationally
en-US：Alibaba Model Studio (China) / Alibaba Model Studio (International)
```

Here, the connection is the Model Studio/DashScope model service, which only writes the range of the cloud overloaded; the logo uses the graphics of the main brand of the cloud without requiring the delete product name to be used.

### 2.3 Other names Conclusions

- `Z.AI` is written in bold; `AI`
- Account provider retains the official English brand name;
- The Moonshot Template's common Chinese name is `Moonshot Kimi`, and the dark side of the Moon is not used in the Kimi shell.
- Other Templates are continuing the current official English brand name; not translated separately by Renderer as Provider ID.

## 3. Template create feedback

The current `handleCreateProvider` is only written UI Logger after the failure is caught, and no user feedback is visible. Targeted behavior:

```text
click Template / createcustomprovider
              |
              v
      Host Atomic creates Personal Provider
              |
      +-------+-------+
      |               |
    success              failure
      |               |
The new Provider       Keep it up Template Selection page
Details page                Display failure banner
```

- failure feedback with the existing banner style and queue at the bottom of the Provider settings right-hand side of the details region;
- The banner contains an error icon and a real error message that is understandable.
- Not new toast on the top of the page, outside the window or inside the Template card;
- Restore state when failure is operational, allowing retry or return;
- Success behaviour maintains access to new Provider details without additional repeating successmessage.
- Logcontinue is used by `packages/ui/src/logger.ts` records, but logs cannot replace user feedback.

## 4. Reasoning Level editor is compacted

Reasoning Level `values` is still an ordered array from low to high. This round only adjusts the interaction density without changing the configuration structure, resolution, default values or Runtime semantics.

Current Each level consists of an outer frame with the minimum height `36px`, a larger horizontal white area and a permanent delete area, visually overweight. The target is changed to a tightly ordered tag:

- The level label uses a common compact height of about `28px`;
- Reducing horizontal padding, tag gaps and delete button positions;
- delete operation weakens default, clearly visible under hover, focus or editstate;
- Keep clickedit, add, delete, drag and drop sequences and keyboard operations;
- Keep `Alt + Left/Right` as a drag-ordered keyboard replacement without displaying additional shortcut text;
- The boundary semanticscontinue of Personal Override follows the existing buil/configurationfield style, without new default/modified buil/text;
- At least one value's binding and repeating value processing maintain current behavior without adding new field validation using UX adjustments.

Reasoning editors test can no longer be used only as a test name, but is completely free from constraints on presenting the structure; at least fixed sizes of class, edit mode size and delete button accessibility should be provided.

## 5. Automation is on the line.

First write the failures test and then modify the implementation.

### 5.1 Logo

- All Built-in Logo on the list meet the square material contract;
- The wordmark is not a reference to the wordmark.
- The key is known, the key is unknown, the key is missing and the resource loading failure is unchanged.
- Light/Dark selection and single material back-continue correctly;
- Template cards, Provider navigation and details headings read the same structured `logo` fact.

### 5.2 Template create

- Desktop E 2 E Really click a Built-in Template, veriycreate and enter the new Provider details;
- verify the new Provider's successor to the Template Endpoint, API Schema, model member and Logo;
- generate the seed name in the current language when verifycreate and weigh it by the host atom;
- Keeping pure custom provider create coverage;
- Insert the createfailure, veriy error banner, retrycapability and page drop-off points at the bottom.
- The SSR static HTML test is not used to replace the real click link.

### 5.3 Reasoning editor

- The following are the main features of the `Alt + Left/Right`:
- The order changes to continue direct writecurrent Draft, without reversing and bouncing.
- The keyboards, Light/Dark and narrow width layout are not overwhelming.

## 6. Not a target

- The reasoning `values[0]` does not change the semantics of the lowest level;
- The following information is not available for the purpose of this article: `reasoningLevelPolicy`
- The Provider Template, Personal Overlay or Registry parsing priority is not changed.
- The first is the "Template search".
- Not modifying the Account Provider page and plan card;
- Do not add a user upload logo or remotely remove any URL Logo;
- Do not restore Provider `enabled` or Settings page Provider Switch;
- The entire warehouse test baseline is not connected to the Provider.

## 7. Finished the standard

- The list of built-in resources does not include non-square Logo, which is the official square material that is traceable to the Ali Cloud;
- Template createfailure has a unified, visible, retrievable bottom line;
- The Reasoning Level editor is significantly tightened while maintaining complete orderly editing capability.
- The built-in template and the real interaction links of the pure custom Provider have E 2 E proof;
- Provider Node Services UI routing is passed;
- The `pnpm --filter @pixcode/desktop typecheck:e2e` is approved;
- The affected Desktop E 2 E is actually executed in a machine or CI with a graphical environment;
- The `pnpm typecheck`, `pnpm lint` and `git diff --check` are approved;
- Submit Conventional Commit and add the real Agent session trailer to the submission message.

## 8. Implementing the result

### 8.1 Logo and name

- new built-in Logo Material Mechanical validation: PNG read fixed pixel size, SVG read `viewBox` or fixed size, the listing resource must be `1:1`;
- Replace the full-text character bar with the square branding graphics used by the official GitHub organization of the Ali Cloud and pack with `80 × 80` transparent PNG with the application;
- The source of the material, the owner and the process of integration continueerecord in `model-provider-logo-sources.json`;
- The Chinese name for the Moonshot Template is `Moonshot Kimi`;
- Built-in Config revision upgraded from `8` to `9` to ensure that name updates are available in official release and refresh links.

### 8.2 Template create feedback

- Template and pure customity point are waiting for the same Host create Promise;
- Save the Template selection page when creatingfailure and use the feedback banner at the bottom of the Provider details to show the actual error and retry operations.
- `ModelProviderSection` continuerecord UI logs, while returning the error to the interaction layer, no longer showing the logs that know the failure, the user can't see the broken chain;
- The new real-click interaction test, fixed failure banners and retry behavior; the desktop E 2 E adds the built-in DeepSeek Template to the real-create, endpoint, schema, model order and logo assert.

### 8.3 Reasoning Level editor

- The level tag is narrowed to `28px` level height, narrowing the gap, left blank horizontally, editinput and delete buttons;
- deletebuttondefault weakens, displaying only when hover/focus, semantics and accessible names remain unchanged;
- Fixed the original testfile extension name that didn't fit current Vitest include, which was actually never collected; the new test real covers compact sizes, keyboard layout, drag, edit, add, delete and Personal Override.

## 9. Verifyrecord

- Provider/UI oriented test: `5` file, `15` bar test all passed;
- The first is the "City of the Dead". `pnpm --filter @pixcode/ui exec tsc --noEmit`
- The first is the "City of the Dead". `pnpm --filter @pixcode/desktop typecheck:e2e`
- The first is the "City of the Dead". `pnpm typecheck`
- `pnpm lint`: Passed, only warehouses have warning;
- This round of file modifications `oxfmt --check`: passed; the full `pnpm fmt:check` is still blocked by `docs/electron`'s existing illegal HTML and `apps/pixcode-cli/tests/gb2312.js` readfailure;
- `pnpm test:unit:affected`: Due to relative staging, the deletedfile has been upgraded to a full-scale unit; `1531` file passes, `1` skip, `2` fail, combined `13078` test passes, `25` skip. The two failures are pre-push `mise-run` assert and E 2 E CLI Config constant count assert, and are not covered by this Todo modification;
- Desktop settings E 2 E: Applications with Agent buildsuccess, but the current Linux environment lacks `xvfb-run`, ChromeDriver cannot create a graphical session before any case is executed; the result is an execution environment block, not a case assertfailure;
- `git diff --check`: Passed by.
