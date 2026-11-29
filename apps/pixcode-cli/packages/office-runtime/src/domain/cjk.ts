/**
 * CJK normalization of PDF text extraction.
 *
 * When Chrome / Skia prints PDF, if the font cmap points the radical-compatible characters and Chinese characters to the same glyph, ToUnicode will write the radical
 * (文→⽽ U+2F42, yellow→⻩ U+2EE9). The picture is correct, but the copy, search, reference, and text read by the model are all wrong. Put here
 * Radicals are mapped back to equivalent Chinese characters: Kangxi radicals press NFKC; radical supplements press Unicode EquivalentUnifiedIdeograph.txt (16.0),
 * Only entries with equivalent words in BMP are accepted, ensuring that both before and after replacement are a UTF-16 unit. Doesn't do overall NFKC: it turns full-width punctuation into half-width.
 */

/** Radical supplement (U+2E80–2EFF) → Equivalent Chinese characters, arranged pair by pair. */
const SUPPLEMENT =
  "⺁factory⺂乛⺃乚⺄一⺅亻⺆冂⺈knife⺉刂⺊BU⺋㔾⺌小⺍小⺎兀⺏尣⺐especially⺒巳⺓幺⺔彑⺖忄⺗心" +
  "⺘扌⺙攵⺛旡⺜日⺝month⺞歺⺟Mother⺠民⺡氵⺢氺⺣灬⺤爫⺥竫⺦丬⺧ox⺨犭⺩王⺫目⺬ Show⺭礻" +
  "⺯糹⺰纟⺱瓓⺲璒⺳㓁⺴Redundant⺶Sheep⺹耂⺺肀⺻聿⺼肉⺾艹⺿艹⻀艹⻁虎⻂衤⻃覀⻄西灷见 Corner" +
  "⻈讠⻉贝⋋车⻌辶⻍辶⻎辶⻏鑑⻐酑⻑长⻒镸long长⻔门⻖阝⻗雨⻘青⻙伟⻚page⻛风⻜飞⻝food" +
  "⻟飠⻠饣⢢horse⻣bone⤤鬼⦥fish⻦bird⻧駧馨wheat⩩黄⪪黾⻫斉⻬千⻭歯⻮ tooth⻯竜⻰龙⻱ turtle⻲亀ⳳ turtle";

const KANGXI_FIRST = 0x2f00;
const KANGXI_LAST = 0x2fd5;
const RADICALS = /[⺀-⻿⼀-⿕]/g;

const EQUIVALENT = new Map<string, string>();
for (let i = 0; i < SUPPLEMENT.length; i += 2) EQUIVALENT.set(SUPPLEMENT[i], SUPPLEMENT[i + 1]);
for (let code = KANGXI_FIRST; code <= KANGXI_LAST; code++) {
  const radical = String.fromCharCode(code);
  EQUIVALENT.set(radical, radical.normalize("NFKC"));
}

/** Replace CJK radical code points with the ideographs they stand for; other text is unchanged. */
export function normalizeCjkCompat(text: string): string {
  return text.replace(RADICALS, (radical) => EQUIVALENT.get(radical) ?? radical);
}
