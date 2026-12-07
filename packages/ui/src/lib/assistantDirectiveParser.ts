export interface ParsedAssistantDirective {
  end: number;
  name: string;
  parameters: Readonly<Record<string, string>> | null;
  raw: string;
  start: number;
}

export type AssistantTextRange = readonly [start: number, end: number];

export interface AssistantDirectiveSyntaxOptions {
  allowSmartQuotes?: boolean;
  allowSingleColon?: boolean;
  allowTripleColon?: boolean;
}

export interface AssistantDirectivePrefixOptions {
  minimumSingleColonPrefixLength?: number;
  singleColonDirectiveNames?: readonly string[];
  tripleColonDirectiveNames?: readonly string[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function createDirectiveStartPattern(
  directiveName: string,
  options: AssistantDirectiveSyntaxOptions = {},
): RegExp {
  // The model occasionally outputs double colons in file references as single/triple colons; it cannot be relaxed globally, otherwise
  // code-comment Other protocols will also be accidentally compatible.opt-in Also rejects matches starting from the middle of consecutive colons.
  const minimumColonCount = options.allowSingleColon ? 1 : 2;
  const maximumColonCount = options.allowTripleColon ? 3 : 2;
  const prefix = `(?<!:):{${minimumColonCount},${maximumColonCount}}`;
  return new RegExp(`${prefix}${escapeRegExp(directiveName)}\\s*\\{`, "g");
}

interface DirectiveQuoteState {
  close: string;
  open: string;
}

function getDirectiveQuoteState(
  character: string | undefined,
  options: AssistantDirectiveSyntaxOptions,
): DirectiveQuoteState | null {
  if (character === '"' || character === "'") {
    return { open: character, close: character };
  }
  // Chinese model output may use pairs of smart quotes; when not recognized, it will degrade to unquoted values.
  // Causes spaces to truncate paths or bring quote characters into subsequent file parsing. only by citation opt-in, keep other directive strict.
  if (!options.allowSmartQuotes) return null;
  if (character === "“") return { open: character, close: "”" };
  if (character === "‘") return { open: character, close: "’" };
  return null;
}

function findDirectiveClosingBrace(
  content: string,
  openBraceIndex: number,
  options: AssistantDirectiveSyntaxOptions,
): number {
  let quote: DirectiveQuoteState | null = null;
  let escaped = false;
  // Nested JSON objects (for example quiz questions) must close at the matching brace, not at
  // the first `}` of an inner object. Arrays do not change the brace depth.
  let depth = 0;

  for (let index = openBraceIndex + 1; index < content.length; index += 1) {
    const character = content[index];
    if (quote !== null) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === quote.close) {
        quote = null;
      }
      continue;
    }

    const quoteState = getDirectiveQuoteState(character, options);
    if (quoteState) {
      quote = quoteState;
    } else if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      if (depth === 0) return index;
      depth -= 1;
    }
  }

  return -1;
}

function parseQuotedValue(
  source: string,
  start: number,
  quote: DirectiveQuoteState,
): { nextIndex: number; value: string } | null {
  let value = "";
  for (let index = start + 1; index < source.length; index += 1) {
    const character = source[index]!;
    if (character === quote.close) return { nextIndex: index + 1, value };
    if (character !== "\\" || index + 1 >= source.length) {
      value += character;
      continue;
    }

    const escapedCharacter = source[index + 1]!;
    if (
      escapedCharacter === quote.open ||
      escapedCharacter === quote.close ||
      escapedCharacter === "\\"
    ) {
      value += escapedCharacter;
    } else {
      // Directive is not JSON; unknown escapes must retain the backslash to avoid corrupting the Windows path.
      value += `\\${escapedCharacter}`;
    }
    index += 1;
  }

  return null;
}

function parseDirectiveParameters(
  source: string,
  options: AssistantDirectiveSyntaxOptions,
): Record<string, string> | null {
  const parameters: Record<string, string> = {};
  let index = 0;

  while (index < source.length) {
    while (index < source.length && /[\s,]/.test(source[index] ?? "")) index += 1;
    if (index >= source.length) return parameters;

    const nameMatch = /^[a-zA-Z_][a-zA-Z\d_-]*/.exec(source.slice(index));
    if (!nameMatch) return null;
    const name = nameMatch[0];
    index += name.length;

    while (index < source.length && /\s/.test(source[index] ?? "")) index += 1;
    if (source[index] !== "=") return null;
    index += 1;
    while (index < source.length && /\s/.test(source[index] ?? "")) index += 1;
    if (index >= source.length) return null;

    let value: string;
    const quote = getDirectiveQuoteState(source[index], options);
    if (quote) {
      const parsedValue = parseQuotedValue(source, index, quote);
      if (!parsedValue) return null;
      value = parsedValue.value;
      index = parsedValue.nextIndex;
    } else {
      const valueStart = index;
      while (index < source.length && !/[\s,]/.test(source[index] ?? "")) index += 1;
      value = source.slice(valueStart, index);
      if (!value) return null;
    }

    if (index < source.length && !/[\s,]/.test(source[index] ?? "")) return null;
    parameters[name] = value;
  }

  return parameters;
}

export function extractAssistantDirectives(
  content: string,
  directiveName: string,
  options: AssistantDirectiveSyntaxOptions = {},
): ParsedAssistantDirective[] {
  if (!content.trim() || !directiveName.trim()) return [];

  const startPattern = createDirectiveStartPattern(directiveName, options);
  const directives: ParsedAssistantDirective[] = [];
  let consumedUntil = 0;
  for (const match of content.matchAll(startPattern)) {
    const start = match.index ?? 0;
    if (start < consumedUntil) continue;
    const openBraceIndex = start + (match[0]?.lastIndexOf("{") ?? -1);
    if (openBraceIndex < start) continue;

    const closingBraceIndex = findDirectiveClosingBrace(content, openBraceIndex, options);
    if (closingBraceIndex < 0) continue;
    const end = closingBraceIndex + 1;
    consumedUntil = end;
    directives.push({
      start,
      end,
      name: directiveName,
      raw: content.slice(start, end),
      parameters: parseDirectiveParameters(
        content.slice(openBraceIndex + 1, closingBraceIndex),
        options,
      ),
    });
  }

  return directives;
}

function mergeRanges(ranges: AssistantTextRange[]): AssistantTextRange[] {
  const sorted = [...ranges].sort((left, right) => left[0] - right[0]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of sorted) {
    const previous = merged.at(-1);
    if (previous && start <= previous[1]) {
      previous[1] = Math.max(previous[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

export function findMarkdownCodeRanges(content: string): AssistantTextRange[] {
  const ranges: Array<[number, number]> = [];
  const fencedRanges: Array<[number, number]> = [];
  let fence: { character: "`" | "~"; length: number; start: number } | null = null;
  let lineStart = 0;

  while (lineStart < content.length) {
    const newlineIndex = content.indexOf("\n", lineStart);
    const lineEnd = newlineIndex < 0 ? content.length : newlineIndex + 1;
    const line = content.slice(lineStart, newlineIndex < 0 ? content.length : newlineIndex);
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) {
        fence = {
          character: marker[0] as "`" | "~",
          length: marker.length,
          start: lineStart,
        };
      } else if (marker[0] === fence.character && marker.length >= fence.length) {
        fencedRanges.push([fence.start, lineEnd]);
        fence = null;
      }
    }
    lineStart = lineEnd;
  }
  if (fence) fencedRanges.push([fence.start, content.length]);
  ranges.push(...fencedRanges);

  for (const match of content.matchAll(/<(code|pre)(?:\s[^>]*)?>[\s\S]*?<\/\1\s*>/gi)) {
    const start = match.index ?? 0;
    ranges.push([start, start + (match[0]?.length ?? 0)]);
  }

  const isFenced = (index: number) =>
    fencedRanges.some(([start, end]) => index >= start && index < end);
  for (let index = 0; index < content.length; index += 1) {
    if (content[index] !== "`" || isFenced(index)) continue;
    let markerLength = 1;
    while (content[index + markerLength] === "`") markerLength += 1;
    const marker = "`".repeat(markerLength);
    const closingIndex = content.indexOf(marker, index + markerLength);
    if (closingIndex < 0 || isFenced(closingIndex)) {
      index += markerLength - 1;
      continue;
    }
    ranges.push([index, closingIndex + markerLength]);
    index = closingIndex + markerLength - 1;
  }

  return mergeRanges(ranges);
}

export function overlapsAssistantTextRanges(
  start: number,
  end: number,
  ranges: readonly AssistantTextRange[],
): boolean {
  return ranges.some(([rangeStart, rangeEnd]) => start < rangeEnd && end > rangeStart);
}

export function findUnclosedAssistantDirectiveStart(
  content: string,
  directiveName: string,
  protectedRanges: readonly AssistantTextRange[] = [],
  options: AssistantDirectiveSyntaxOptions & {
    isParameterPrefix?: (source: string) => boolean;
  } = {},
): number | null {
  const startPattern = createDirectiveStartPattern(directiveName, options);
  let unclosedStart: number | null = null;
  for (const match of content.matchAll(startPattern)) {
    const start = match.index ?? 0;
    const openBraceIndex = start + (match[0]?.lastIndexOf("{") ?? -1);
    if (
      openBraceIndex < start ||
      overlapsAssistantTextRanges(start, openBraceIndex + 1, protectedRanges)
    ) {
      continue;
    }
    if (findDirectiveClosingBrace(content, openBraceIndex, options) < 0) {
      // Only directive halves that still match the "parameter prefix" are hidden. Appears again after closing quotation marks
      // In normal text, parameter parsing will fail, so the original text is retained to avoid missing `}` from swallowing up the following text.
      const parameterPrefix = content.slice(openBraceIndex + 1);
      let quote: DirectiveQuoteState | null = null;
      let escaped = false;
      for (const character of parameterPrefix) {
        if (quote !== null) {
          if (escaped) escaped = false;
          else if (character === "\\") escaped = true;
          else if (character === quote.close) quote = null;
        } else {
          quote = getDirectiveQuoteState(character, options);
        }
      }
      const isParameterPrefix =
        options.isParameterPrefix?.(parameterPrefix) === true ||
        parseDirectiveParameters(parameterPrefix, options) !== null ||
        quote !== null ||
        /(?:^|[\s,])[a-zA-Z_][a-zA-Z\d_-]*\s*(?:=\s*)?$/.test(parameterPrefix);
      if (isParameterPrefix) unclosedStart = start;
    }
  }
  return unclosedStart;
}

/**
 * When the streaming tail begins to output the specialized directive, it first temporarily stores the content that still matches the protocol name prefix.
 * Only the continuous tail at the end of the text is checked, and the Markdown code range is skipped; once the prefix is ​​forked, null is returned to allow the text to be displayed as usual.
 */
export function findAssistantDirectivePrefixStart(
  content: string,
  directiveNames: readonly string[],
  protectedRanges: readonly AssistantTextRange[] = [],
  options: AssistantDirectivePrefixOptions = {},
): number | null {
  const singleColonNames = new Set(options.singleColonDirectiveNames ?? []);
  const tripleColonNames = new Set(options.tripleColonDirectiveNames ?? []);
  const minimumSingleColonPrefixLength = options.minimumSingleColonPrefixLength ?? 2;

  for (let index = content.length - 1; index >= 0; index -= 1) {
    if (content[index] !== ":") continue;
    if (content[index - 1] === ":") continue;
    if (overlapsAssistantTextRanges(index, index + 1, protectedRanges)) continue;

    const suffix = content.slice(index);
    const isPrefix = directiveNames.some((directiveName) => {
      const canonicalName = `::${directiveName}`;
      const tripleColonName = `:::${directiveName}`;
      if (
        tripleColonNames.has(directiveName) &&
        suffix.startsWith(":::") &&
        (tripleColonName.startsWith(suffix) ||
          (suffix.startsWith(tripleColonName) &&
            /^\s*$/.test(suffix.slice(tripleColonName.length))))
      ) {
        return true;
      }
      if (
        suffix.startsWith("::") &&
        (canonicalName.startsWith(suffix) ||
          (suffix.startsWith(canonicalName) && /^\s*$/.test(suffix.slice(canonicalName.length))))
      ) {
        return true;
      }

      if (!singleColonNames.has(directiveName) || suffix.length < minimumSingleColonPrefixLength) {
        return false;
      }
      const compatibilityName = `:${directiveName}`;
      if (compatibilityName.startsWith(suffix)) return true;
      return (
        suffix.startsWith(compatibilityName) && /^\s*$/.test(suffix.slice(compatibilityName.length))
      );
    });
    if (isPrefix) return index;
  }
  return null;
}

interface JsonRepairFrame {
  kind: "{" | "[";
  expect: "key" | "colon" | "value" | "commaOrClose";
  count: number;
}

/**
 * Repair punctuation mistakes weak models make inside a native directive without inventing
 * content. The scanner tracks the JSON grammar and fixes only transitions that are impossible in
 * valid JSON:
 *
 * - a `"key":` token while an array is still open (the closing `]` was omitted),
 * - a closing token for the wrong container (`{"a":[1}`),
 * - a missing comma between elements/properties,
 * - a missing colon after a key,
 * - a trailing (or duplicate) comma.
 *
 * A truncated payload is intentionally not completed at end-of-input: silently rendering half a
 * quiz would be worse than the invalid placeholder. The repaired text still has to pass the
 * strict shared schema, so a structurally valid but semantically wrong payload is rejected.
 */
export function repairAssistantDirectiveJson(raw: string): string {
  const output: string[] = [];
  const stack: JsonRepairFrame[] = [];

  const top = (): JsonRepairFrame | undefined => stack[stack.length - 1];
  const completeValue = (frame: JsonRepairFrame | undefined): void => {
    if (!frame) return;
    frame.expect = "commaOrClose";
    frame.count += 1;
  };
  const lastSignificantIndex = (): number => {
    for (let index = output.length - 1; index >= 0; index -= 1) {
      if (!/\s/u.test(output[index] ?? "")) return index;
    }
    return -1;
  };
  const removeTrailingComma = (): void => {
    const index = lastSignificantIndex();
    if (index >= 0 && output[index] === ",") output.splice(index, 1);
  };
  const stringEnd = (start: number): number => {
    let escaped = false;
    for (let index = start + 1; index < raw.length; index += 1) {
      const character = raw.charAt(index);
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === '"') {
        return index + 1;
      }
    }
    return -1;
  };
  const isKeyAhead = (start: number): boolean => {
    const end = stringEnd(start);
    if (end < 0) return false;
    let index = end;
    while (index < raw.length && /\s/u.test(raw.charAt(index))) index += 1;
    return raw.charAt(index) === ":";
  };
  // The array element finished earlier; the next token is a key of the parent object. Move the
  // separator comma behind the inserted `]` so the array does not end with a trailing comma.
  const closeArrayBeforeParentKey = (): void => {
    const comma = lastSignificantIndex();
    if (comma >= 0 && output[comma] === ",") {
      output.splice(comma, 1, "]", ",");
    } else {
      output.push("]");
    }
    stack.pop();
    const parent = top();
    completeValue(parent);
    // A comma now separates the array from the parent key, so the key is already admissible.
    if (parent && comma >= 0 && output[comma] === "]") parent.expect = "key";
  };

  let index = 0;
  while (index < raw.length) {
    const character = raw.charAt(index);
    if (/\s/u.test(character)) {
      output.push(character);
      index += 1;
      continue;
    }

    if (character === '"') {
      let frame = top();
      if (frame?.kind === "[" && isKeyAhead(index)) {
        closeArrayBeforeParentKey();
        frame = top();
      }
      const key = isKeyAhead(index);
      if (frame?.kind === "{" && frame.expect === "commaOrClose" && key) {
        output.push(",");
        frame.expect = "key";
      } else if (frame?.kind === "{" && frame.expect === "colon") {
        output.push(":");
        frame.expect = "value";
      } else if (frame && frame.expect === "commaOrClose") {
        output.push(",");
      }
      const keyPosition =
        frame?.kind === "{" && (frame.expect === "key" || (frame.expect === "commaOrClose" && key));
      const end = stringEnd(index);
      if (end < 0) {
        // Unterminated string: leave the rest untouched, the caller keeps the invalid state.
        output.push(raw.slice(index));
        break;
      }
      output.push(raw.slice(index, end));
      index = end;
      frame = top();
      if (keyPosition && frame?.kind === "{") {
        frame.expect = "colon";
      } else {
        completeValue(frame);
      }
      continue;
    }

    if (character === "{" || character === "[") {
      const frame = top();
      if (frame?.expect === "commaOrClose") output.push(",");
      else if (frame?.expect === "colon") output.push(":");
      output.push(character);
      stack.push({ kind: character, expect: character === "{" ? "key" : "value", count: 0 });
      index += 1;
      continue;
    }

    if (character === "}" || character === "]") {
      const expected = character === "}" ? "{" : "[";
      while (stack.length > 0 && top()?.kind !== expected) {
        const frame = stack.pop();
        if (!frame) break;
        if (frame.expect === "key" || frame.expect === "value") removeTrailingComma();
        output.push(frame.kind === "{" ? "}" : "]");
        completeValue(top());
      }
      const frame = stack.pop();
      if (frame) {
        if ((frame.expect === "key" || frame.expect === "value") && frame.count > 0) {
          removeTrailingComma();
        }
        output.push(character);
        completeValue(top());
      } else {
        output.push(character);
      }
      index += 1;
      continue;
    }

    if (character === ",") {
      const frame = top();
      if (frame?.expect === "commaOrClose") {
        frame.expect = frame.kind === "{" ? "key" : "value";
        output.push(character);
      }
      // Otherwise this is a leading or duplicate comma; drop it. A later closer also removes a
      // trailing comma, so `[,]`/`{"a":1,,}` become valid.
      index += 1;
      continue;
    }

    if (character === ":") {
      const frame = top();
      if (frame?.kind === "{") frame.expect = "value";
      output.push(character);
      index += 1;
      continue;
    }

    const literal = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/u.exec(raw.slice(index));
    if (literal) {
      const frame = top();
      if (frame?.expect === "commaOrClose") output.push(",");
      else if (frame?.expect === "colon") output.push(":");
      output.push(literal[0]);
      completeValue(top());
      index += literal[0].length;
      continue;
    }

    // Unknown token: copy it so JSON.parse still reports the real failure.
    output.push(character);
    index += 1;
  }

  return output.join("");
}
