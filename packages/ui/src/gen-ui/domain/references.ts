import {
  genUiReferenceSchema,
  interactiveFlashcardsSchema,
  interactiveQuizSchema,
  type GenUiReference,
  type InteractiveFlashcards,
  type InteractiveQuiz,
} from "@pixcode/shared/gen-ui";
import {
  extractAssistantDirectives,
  findAssistantDirectivePrefixStart,
  findMarkdownCodeRanges,
  findUnclosedAssistantDirectiveStart,
  repairAssistantDirectiveJson,
} from "../../lib/assistantDirectiveParser.js";
export type GenUiPart =
  | { kind: "text"; text: string }
  | { kind: "ui"; reference: GenUiReference; offset: number }
  | { kind: "quiz"; quiz: InteractiveQuiz; offset: number }
  | { kind: "flashcards"; flashcards: InteractiveFlashcards; offset: number }
  | { kind: "legacy" }
  | { kind: "pending" | "invalid" };
interface ReferenceCandidate {
  start: number;
  end: number;
  directiveName: "visualize" | "quiz" | "flashcards" | "lesson";
  decode(): unknown;
}
// Reference fields are all strings; after the complete string, it may still stop at key, colon, value or comma.
// Only the JSON parameter prefix is ​​recognized, and the normal text that appears after the missing right bracket cannot be hidden together.
const jsonString = String.raw`"(?:[^"\\\r\n]|\\.)*"`;
const jsonParameterPrefix = new RegExp(
  String.raw`^\s*(?:${jsonString}\s*:\s*${jsonString}\s*,\s*)*(?:${jsonString}(?:\s*:\s*(?:${jsonString})?)?)?\s*$`,
);
// Quiz and flashcard directives carry nested arrays, so the visualize-only quoted-string
// prefix is not enough to recognize an unfinished directive. Accept only JSON tokens and separators.
const jsonValueParameterPrefix =
  /^\s*(?:(?:"(?:[^"\\\r\n]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}[\],:])\s*)*$/u;
/**
 * A weak model sometimes writes `{"id":"B":"Option text"}` instead of
 * `{"id":"B","text":"Option text"}`. Inside a quiz directive that token pair is never valid
 * JSON, so restore the missing key. The schema still validates ids, answer references, and
 * option counts.
 */
function repairQuizOptionKey(json: string): string {
  return json.replace(
    /("id"\s*:\s*"(?:[^"\\\r\n]|\\.)*")\s*:\s*("(?:[^"\\\r\n]|\\.)*")/gu,
    '$1,"text":$2',
  );
}

export function projectGenUiReferences(text: string, completed: boolean): GenUiPart[] {
  const ranges = findMarkdownCodeRanges(text);
  const parts: GenUiPart[] = [];
  // Even if the actual model reads the Unicode example, it will output ::visualize; reuse the existing parameters and parse them, and then verify them uniformly.
  // Avoid text being treated as ordinary text, and avoid bypassing code area exclusions, completion thresholds, or execution-side path constraints.
  const decodeDirective = (
    directive: {
      parameters: Readonly<Record<string, string>> | null;
      raw: string;
    },
    directiveName: ReferenceCandidate["directiveName"],
  ): unknown => {
    if (directive.parameters) return directive.parameters;
    const json = directive.raw.slice(directive.raw.indexOf("{"));
    try {
      return JSON.parse(json);
    } catch {
      // Small routers occasionally omit `],` or the `"text"` key of an option. Repair only
      // impossible token sequences; the result still has to pass the strict shared schema, so
      // an invented or wrong value remains invalid.
      const structurallyRepaired = repairAssistantDirectiveJson(
        directiveName === "quiz" ? repairQuizOptionKey(json) : json,
      );
      return JSON.parse(structurallyRepaired);
    }
  };
  const candidates: ReferenceCandidate[] = [
    ...extractAssistantDirectives(text, "visualize").map((directive) => ({
      ...directive,
      directiveName: "visualize" as const,
      // The actual reply will retain the JSON parameters of the skill but output the ::visualize prefix; a common directive
      // To only parse key=value, you need to decode JSON in Gen UI and follow the same strict schema. Other instructions cannot be relaxed.
      decode: () => decodeDirective(directive, "visualize"),
    })),
    ...extractAssistantDirectives(text, "quiz").map((directive) => ({
      ...directive,
      directiveName: "quiz" as const,
      decode: () => decodeDirective(directive, "quiz"),
    })),
    ...extractAssistantDirectives(text, "flashcards").map((directive) => ({
      ...directive,
      directiveName: "flashcards" as const,
      decode: () => decodeDirective(directive, "flashcards"),
    })),
    // Retired native lesson directives still exist in saved conversations. Hide the raw JSON
    // and point the user at the dynamic visual path instead of rendering a legacy card.
    ...extractAssistantDirectives(text, "lesson").map((directive) => ({
      ...directive,
      directiveName: "lesson" as const,
      decode: () => decodeDirective(directive, "lesson"),
    })),
  ];
  const unclosedStarts = (["visualize", "quiz", "flashcards", "lesson"] as const)
    .map((name) =>
      findUnclosedAssistantDirectiveStart(text, name, ranges, {
        isParameterPrefix: (source) =>
          (name === "visualize" ? jsonParameterPrefix : jsonValueParameterPrefix).test(source),
      }),
    )
    .filter((start): start is number => start !== null);
  if (unclosedStarts.length > 0) {
    candidates.push({
      start: Math.min(...unclosedStarts),
      end: text.length,
      directiveName: "visualize",
      decode: () => null,
    });
  }
  for (const match of text.matchAll(/visualize/gu)) {
    const start = match.index;
    const end = text.indexOf("", start + match[0].length);
    candidates.push({
      start,
      end: end < 0 ? text.length : end + 1,
      directiveName: "visualize",
      decode: () => (end < 0 ? null : JSON.parse(text.slice(start + match[0].length, end))),
    });
  }
  let cursor = 0;
  let emittedInteractive = false;
  for (const candidate of candidates.sort((left, right) => left.start - right.start)) {
    const { start, end } = candidate;
    if (ranges.some(([from, to]) => start >= from && start < to) || start < cursor) continue;
    if (start > cursor) parts.push({ kind: "text", text: text.slice(cursor, start) });
    cursor = end;
    if (!completed) {
      parts.push({ kind: "pending" });
      continue;
    }
    try {
      const decoded = candidate.decode();
      if (candidate.directiveName === "lesson") {
        parts.push({ kind: "legacy" });
        emittedInteractive = true;
      } else if (candidate.directiveName === "quiz") {
        parts.push({
          kind: "quiz",
          quiz: interactiveQuizSchema.parse(decoded),
          offset: start,
        });
        emittedInteractive = true;
      } else if (candidate.directiveName === "flashcards") {
        parts.push({
          kind: "flashcards",
          flashcards: interactiveFlashcardsSchema.parse(decoded),
          offset: start,
        });
        emittedInteractive = true;
      } else {
        parts.push({ kind: "ui", reference: genUiReferenceSchema.parse(decoded), offset: start });
      }
    } catch {
      parts.push({ kind: "invalid" });
    }
  }
  let tailEnd = text.length;
  if (!completed) {
    const prefix = findAssistantDirectivePrefixStart(
      text,
      ["visualize", "quiz", "flashcards", "lesson"],
      ranges,
    );
    if (prefix !== null && prefix >= cursor) tailEnd = prefix;
    const index = text.lastIndexOf("");
    if (
      index >= cursor &&
      !ranges.some(([from, to]) => index >= from && index < to) &&
      "visualize".startsWith(text.slice(index))
    )
      tailEnd = Math.min(tailEnd, index);
  }
  const tail = text.slice(cursor, tailEnd);
  // Some models append a dangling directive prefix (`::`) after a completed card. It is not
  // content and should not appear as prose next to the card.
  if (tail && !(emittedInteractive && /^\s*:{2,3}\s*$/u.test(tail))) {
    parts.push({ kind: "text", text: tail });
  }
  return parts;
}
