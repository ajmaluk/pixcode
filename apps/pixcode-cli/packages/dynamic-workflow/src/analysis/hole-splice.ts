import { SCRIPT_PRELUDE_LENGTH, type ScriptLoc } from "../compiler/compile.js";
import { holePrefixOf } from "./hole-id.js";
import type { SiteTable } from "./sites.js";

/**
 * Two plain text tools to complete the service (execution-engine.md "The fill service's checks"): spell the function body into
 * Leave blank calls, and review the stability of the site table before and after completion. Neither of them touches the engine or journal, and run service is called sequentially.
 */

/** Splicing result: new text, script line number of the first inserted line (1-based) and number of inserted lines. */
export interface SplicedHoleBody {
  text: string;
  insertedAtLine: number;
  insertedLines: number;
}

/** The function body is indented by the number of spaces it needs to be indented relative to the call. */
const BODY_EXTRA_INDENT = 2;

/**
 * Put `body` as the last argument into a blank call: insert `, async () => {\n<body>\n}` immediately after the **last argument**,
 * Each line of the function body is indented by the calling line plus two spaces, and the right curly brace is indented by the calling line. Returns `undefined` when the blank is not in the table
 * Or there is already a function body - completing an already completed blank is not something that splicing can express.
 *
 * The insertion point is at the end of the last actual parameter rather than before the right bracket: 2026-09-28 In the first actual test, the main agent was written according to the prettier habit.
 * `hole<T>(\n  "name",\n  \`prompt\`,\n);` - a trailing comma after the prompt - inserting before the closing paren yields `, , async`,
 * The four grammatical errors are all anchored in the draft, and the draft is not wrong. After the end of the actual parameters, the original trailing comma and newline remain in the function body
 * After (`}, \n)`), it is still a legal call; the comments between the closing brackets of the actual parameter are also retained as they are.
 *
 * `insertedAtLine` is the line number of the first function body line in the new script (`, async () => {` is left at the end of the last argument
 * line), `insertedLines` is the number of new line breaks (the number of function body lines + the line of the right curly brace): the diagnosis is divided into "Completion" based on these two numbers
 * "In document" and "In draft".
 */
export function spliceHoleBody(
  scriptText: string,
  table: SiteTable,
  holeSiteId: string,
  body: string,
): SplicedHoleBody | undefined {
  const site = table.holes.find((hole) => hole.id === holeSiteId);
  if (site === undefined || site.body !== undefined) return undefined;
  const lastArg = site.call.arguments[site.call.arguments.length - 1];
  if (lastArg === undefined) return undefined;
  const insertAt = lastArg.getEnd() - SCRIPT_PRELUDE_LENGTH;
  const lineStart = scriptText.lastIndexOf("\n", site.call.getStart() - SCRIPT_PRELUDE_LENGTH) + 1;
  const indent = /^[ \t]*/.exec(scriptText.slice(lineStart))?.[0] ?? "";
  const bodyIndent = `${indent}${" ".repeat(BODY_EXTRA_INDENT)}`;
  const bodyLines = body.replace(/\r?\n$/, "").split(/\r?\n/);
  const inserted = [
    ", async () => {",
    ...bodyLines.map((line) => (line.trim() === "" ? "" : `${bodyIndent}${line}`)),
    `${indent}}`,
  ];
  const before = scriptText.slice(0, insertAt);
  const text = `${before}${inserted.join("\n")}${scriptText.slice(insertAt)}`;
  const callLine = before.split("\n").length; // The line ending with the last argument (1-based)
  return { insertedAtLine: callLine + 1, insertedLines: inserted.length - 1, text };
}

/** Result of stability review: passed, or a sentence explaining which id changed where. */
export type SiteStability = { ok: true } | { ok: false; detail: string };

interface LocatedSite {
  id: string;
  loc: ScriptLoc;
}

function everySite(table: SiteTable): LocatedSite[] {
  return [
    ...table.asks,
    ...table.actors,
    ...table.worldReads,
    ...table.joins,
    ...table.reports,
    ...table.artifacts,
    ...table.holes,
  ].map((site) => ({ id: site.id, loc: site.loc }));
}

/**
 * The stability of the site table before and after completion (the site id stability rules of docs/analysis.md "Sites" extend to "adding function body"):
 * Each id (all types) of `before` is in `after`, and the position remains unchanged or - when it falls after the insertion point - the line number is moved back as a whole
 * `insertedLines`; every id in `after` that is not in `before` is written by this completion: with `<holeSiteId>/`
 * The prefix, or the newly left blank space in the function body (`fill` is linked to `holeSiteId`) and the site in the body. No matter which one is not true
 * It's the host's fault (the parser's numbering rule is broken), run can't get the id it can't access.
 *
 * The site after the insertion point on the same line as the insertion point (`await hole(...); agent("a")` is written on one line) with the line number moved back but the column number
 * Changed: That line only compares line numbers.
 */
export function checkSiteStability(
  before: SiteTable,
  after: SiteTable,
  holeSiteId: string,
  insertedAtLine: number,
  insertedLines: number,
): SiteStability {
  const afterById = new Map(everySite(after).map((site) => [site.id, site.loc]));
  const parenLine = insertedAtLine - 1;
  for (const site of everySite(before)) {
    const moved = afterById.get(site.id);
    if (moved === undefined)
      return { detail: `site ${site.id} vanished after the fill`, ok: false };
    const shifted = site.loc.line >= parenLine;
    const expectedLine = shifted ? site.loc.line + insertedLines : site.loc.line;
    const sameLine =
      moved.line === expectedLine || (site.loc.line === parenLine && moved.line === site.loc.line);
    const sameColumn = site.loc.line === parenLine || moved.column === site.loc.column;
    if (!sameLine || !sameColumn) {
      return {
        detail:
          `site ${site.id} moved from ${site.loc.line}:${site.loc.column} to ${moved.line}:${moved.column}` +
          ` (expected line ${expectedLine})`,
        ok: false,
      };
    }
  }
  const known = new Set(everySite(before).map((site) => site.id));
  // The blank space written this time is completed: the `fill` chain leads all the way to the completed blank space (the remaining blank space in the body, and the filled-in space in the body).
  const fillOf = new Map(after.holes.map((hole) => [hole.id, hole.fill]));
  const writtenByFill = (holeId: string): boolean => {
    for (let cur: string | undefined = holeId; cur !== undefined; cur = fillOf.get(cur)) {
      if (cur === holeSiteId) return true;
    }
    return false;
  };
  for (const site of everySite(after)) {
    if (known.has(site.id)) continue;
    const owner = holePrefixOf(site.id) ?? site.id;
    if (!writtenByFill(owner)) {
      return { detail: `site ${site.id} appeared outside the fill of ${holeSiteId}`, ok: false };
    }
  }
  return { ok: true };
}
