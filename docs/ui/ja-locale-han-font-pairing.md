# Chinese font pairs under the Japanese interface

## Background

The lineless positive text inn is `ui-sans-serif, system-ui, sans-serif` The characters of the Chinese-Japanese-Handyon by `<html lang>` Decision `PixCodeIntlProvider` Follow the interface language for writing. Interface language is Japanese `lang="ja-JP"`, the Japanese word gets the correct Japanese text.

## Problems (recovered)

macOS When you display Chinese content (Chinese message, task title, file name, etc.) under the Japanese interface, the same sentence is mixed in two fonts:

- The Chinese characters in Japanese text are Hiragino Kaku Gothic Pron.
- The type of word not found in the Japanese text (this, questions, questions, please, say...) goes back to the platinum.

The two fonts have different font sizes and reset slots. `font-weight: 500` The most obvious is Hiragino, with only W3 / W6, press W3 rendering; The platinum side has Medium, which is retrofitted by Medium, and which is in the same sentence, is a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a bit of a word.

`system-ui` . The return chain is determined by the system and the font that is written behind it does not work, so it cannot be resolved by adding a font to the end of the font stack.

## Rule

- Only `:root:lang(ja)` , the other interface languages keep the system default.
- With a belt. `unicode-range` It's... `@font-face` Just take over the Han characters and... CJK Marker, Spanish still goes SF, pseudonyms still goes system Japanese text:
  - `PixCode Han JP`: Hiragino Sans (W3/W6), which ensures that Japanese is still Japanese.
  - `PixCode Han SC`: Hiragino Sans GB (W3 / W6), short-words for the text body to be filled with Japanese.
- The two are of the Hiragino family, with the same size and type of slotting and a common sense of timing.
- In Japanese, the selected local elements of other languages are marked in a visible format (in Japanese). `lang` Not Japanese, for example, in the Language Selection List. `lang="zh-CN"` Can not delete folder:%s: Invalid operation `lang` Selects the font. The rules are in place. `@layer base`, do not overwrite `font-mono` , and so on.
- Reload: Only 400 (W3) and 700 (W6) are declared, 300/500 to W3,600 and above to W6. The Hiragino Kaku Gothic Pron, which was returned to the system prior to the restoration, also had a W3/W6, with unchanged slots.
- Only refer to system local fonts (`local()`) does not pack font files. When Windows / Linux cannot find these fonts `@font-face` Automatically lapsed and reverted to the old system without changing the status quo.

## Not within range.

- Korean Interface `lang="ko"` The Chinese text under this heading has not been processed.
- The Chinese content of the English-Russian interface on the Japanese language system is not processed: this is not possible at this time CSS I've been told the system's preferred. CJK Languages.

## Receiving and Inspection

- macOS The Japanese interface, where the text "This problem needs to be reproduced and processed" is reworded to 400/ 500/ 600 words, and the Han word only uses Hiragino Sans and Hiragino Sans GB, and does not appear on the platinum side.
- The Japanese interface case has a pseudonym and a Western script that is consistent with the pre-rehabilitation.
- Chinese Interface `lang="zh-CN"`) Rendering the same, and all the Chinese words are platinum.
- Under Japanese Interface `lang="zh-CN"` All the elements of the Hampshire are platinum squares. Together. `font-mono` . The element is still equal to the width font.
