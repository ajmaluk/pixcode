# Chat Empty Time Greeting

The empty title of the new dialogue draft no longer displays a workspace or project name, but a welcome word by user ' s local time. The text is used to reduce the misunderstanding of the "system-created mission" and to avoid tying the words of the portal to specific items.

## Behaviour

- Use the browser/renderer on the user device to select the file in the current local hour number, without the service, workspace or remote host time zone.
- Time-frame breakdown:
  - `05:00-08:59`: Morning
  - `09:00-11:59`: Morning
  - `12:00-13:59`: noon
  - `14:00-17:59`: Afternoon
  - `18:00-22:59`: Night
  - `23:00-04:59`: Late at night
- The paperwork must go. `packages/ui` i18n locale, not a visible string for a user with hard coded components.
- No title file inserted workspace/project Name, avoid confusion with the current workspace, remote workspace information or remote control context of a mobile phone.
- The noon text uses the term "suspension" in order to avoid a continued emphasis on moving forward.
- In the afternoon, the text was written in the light of the words "to be followed by an assistant", rather than in the form of a web-based expression that might weaken the professionality of the work scene, such as "fish touch".
- It is a simple reminder to take care of the user, who is tired of not pre-supposing.

## Chinese Crew

| Period     | Documentation                                     |
| ---------- | ------------------------------------------------- |
| Morning.   | Good morning. It's a new day.                     |
| Morning    | Good morning. Is there anything I can do for you? |
| Noon       | Good afternoon. Would you like to take a break?   |
| Afternoon  | Good afternoon. I'll take care of it.             |
| Evening    | Good evening. It's been a long day.               |
| Late night | It's late. Don't forget to take care of yourself. |

## English Language

The English language retains the same paragraph of time with the natural local expression and does not translate the Chinese language word word word for word.

| Period        | Documentation                                |
| ------------- | -------------------------------------------- |
| Early morning | Morning, ready when you are                  |
| Morning       | Morning, how can I help?                     |
| Noon          | Noon break?                                  |
| Afternoon     | Good afternoon! Leave the rest to me.        |
| Evening       | Evening, nice work today                     |
| Late night    | It's late—remember to take care of yourself. |

## Visual

- Title with UI default lineless font, not `font-serif`.
- Keeps the original larger title level on the desktop end, while the remote-controlled draft form of the mobile phone retains a compact title level.
- The file needs to be compatible with the English-Chinese differences and does not depend on the spelling or fixed width of the project.
- A blank Logo continues to use internal line frame graphics on the light theme; Use dark theme `packages/ui/src/assets/Z.svg` and avoids the simultaneous positioning of two graphics or their recognition by the reader through the theme category replaying. Keeps the bottom of the light-colored line frame graphics in a gradual mask and `opacity-70`; Dark resources should be incremental and transparent, and should not be superimposed on public masks or transparency.

## Packagings become wide and narrow

The desktop title follows the existing range of 20-30 px and is measured according to the width of the title itself and the width of the original text; Cell phone remote-controlled 20px. When the minimum font is reached, the long-form case is allowed to change lines automatically, without specification or omission. Toggle re-measurement of language, occupational patterns and time periods.

Title number only DOM Layout projection. When the packaging changes width, it must be ready for adaptation before drawing, without changing lines with old fonts, raising headings and lower input frames, and then retrenching in the subsequent frame. No delay or additional dimensions of animation shall be used to mask the intermediate state.

```text
Sidebar switch/drag → Container width changes → Measure and update font size in the same layout notification → Draw
Language / time period / career mode → React submission → layout effect measurement → drawing
```

## Revert acceptance.

| ID    | scene                                                                                                          | The assertion.                                                                                                                                                                                                                                              |
| ----- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DGJ01 | Real desktop drafts empty, right panel spread, close and drag; English, Chinese, Deep Subjects                 | (a) The full process title is appropriate for the current width; Titles that could have been shown in a single line with a matching font should not have been converted into two lines for a short time; Enter box should not be added down and bounce back |
| DGJ02 | Real title components, packagings are directly narrow, continuously wide/shrink, fast reverse, toggle language | Excessive line heights due to the absence of old fonts for pre-formulation sampling; (a) Restoration of the font after width; No ResizeObserver loop error                                                                                                  |
| DGJ03 | Cellular Web Threading Title, 390px, and Threshold, Chinese, Deep Subjects                                     | Maintain 20 px; The long story can be changed naturally. All text is visible, no horizontal spills.                                                                                                                                                         |

DGJ01 Use `ui-shell/composer/draft-greeting-layout.test.ts`; DGJ02/03 Use `packages/ui/test/browser/manual-review/pending/draft-greeting-layout.test.mjs`. Operation of evidence and platform boundary recording [Side Pane Overwrite Matrix](../testing/side-pane-tabs-e2e-coverage-matrix.md).
