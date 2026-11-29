/**
 * Compile-time collection and diagnosis of artifacts.
 *
 * ⚠ Terminology: The artifact of this module is a **user interface product** - a file published by the script to the user via `artifact.*` /
 * markdown / preset Kanban board. `artifact-types.ts` in the same directory refers to **another** artifact: the site's
 * Typed output values ​​(for the model to see). The two are unrelated.
 *
 * Two outputs:
 *
 * 1. `declaredArtifacts` (compiled products, according to `commands` of `collectWorldRunCommands`): script declaration
 *    Artifact list `[{id, kind}]`, deduplicated and sorted by id. The Hub and Viewer can show this **before** it runs.
 *    What the workflow will produce.
 * 2. Positioning diagnosis (facade-misuse sibling): id must be a compile-time literal, and the label must point to a declared preset.
 *    The same id cannot span two member types, and preset declarations should not be placed in loop bodies/callbacks/conditional branches.
 *
 * Why id must be a compile-time literal (the same as cmd of `world.run` and name of `phase`): a runtime
 * The newly formed id has no displayable object - it cannot be included in the "to be produced" list, and rules such as "two types of the same id"
 * There is only one way left: the running period. Educational reform occurs on the cheaper side.
 *
 * Division of labor with the runtime: This time only does the half that can be seen through the literal. The real door is in the engine - `ArtifactKindMismatch`
 * /`ArtifactRedeclared`/`ArtifactUndeclared`/`ArtifactCapExceeded` are all covered during runtime, because
 * The declared **execution order** (which one runs first) cannot be seen statically. Therefore, this module will only miss false positives and will not false positives**.
 * The only exception is hoisting diagnostics (see {@link ARTIFACT_HOISTING_CODE}).
 */

import ts from "typescript";
import type { CompileDiagnostic, ScriptLoc, WorkflowProgram } from "../compiler/compile.js";
import { ARTIFACT_CAPS, ARTIFACT_ID_PATTERN } from "../facade/artifact-caps.js";
import { isArtifactPresetOp, type ArtifactOp } from "../facade/registry.js";
import { findWorkflowBody, type ArtifactSite, type SiteTable } from "./sites.js";

/**
 * The compile-time diagnostic code of the product (9001 = facade-siting, 9002 = schema, 9003 = world-run, 9004 = phase,
 * 9005/9006 = actor name, extended). Coverage: non-literal/empty/overlong/illegal character ids, reuse of the same id across categories,
 * Three ways to make mistakes with the `report` tag. All are **statically determined** errors - none of which would accidentally damage a legitimate script.
 */
export const ARTIFACT_DECLARATION_CODE = 9007;

/**
 * The preset declaration is in the loop body/callback/conditional branch ("the declaration is mentioned at the top level, once"), and is a separate code instead of
 * The reason for reusing 9007 is exactly the same as the separation of 9005/9006: **different certainty**.
 *
 * Repeated declarations with the same spec in the loop are actually idempotent no-op at runtime, so this clause will theoretically give a false positive. accept it
 * The reason is that the cost is asymmetric - the fix is ​​free (move the statement to the top of the script), while the cost of not reporting is a kanban statement hidden in the
 * In the third-level callback, the reader has to run it again to know whether it has been declared or not. Reading end (fixture corpus, future relaxed files)
 * Therefore, it needs to be distinguished from 9007, and shunting by error text is prohibited everywhere in this warehouse.
 */
export const ARTIFACT_HOISTING_CODE = 9008;

/**
 * Both **different** ids have the literal `primary: true` written.
 * The same certainty as 9008: marking one of the mutually exclusive branches will work during runtime, but the card and sideboard will only take the lead in one deliverable.
 * I can’t tell which part of the script is unfinished. Only recognizes the literal `true`; the calculated flag is left to the engine's `ArtifactPrimaryConflict`.
 */
export const ARTIFACT_PRIMARY_CONFLICT_CODE = 9009;

/** A product of the script declaration: id and its member types. */
export interface DeclaredArtifact {
  id: string;
  /** Member types (`file` / `markdown` / `chart` / `table` / `metrics` / `board`). */
  kind: ArtifactOp;
}

export interface ArtifactDeclarations {
  /** List of products declared by the script: deduplication, dictionary order by id (isomorphic products of `declaredCommands`). */
  declaredArtifacts: DeclaredArtifact[];
  /** Positioning diagnosis; if it is not empty, the script cannot be submitted. */
  diagnostics: CompileDiagnostic[];
}

/** The lexical position of the preset declaration should not be used. */
type HoistingContext = "loop" | "callback" | "conditional";

const HOISTING_MESSAGE: Record<HoistingContext, string> = {
  callback:
    "a preset artifact declared inside a callback: hoist it to the top level and declare it once. " +
    "A preset is a declaration, not a step — it says how the items tagged with its id are drawn, " +
    "and the tagged report() calls are what fill it in. Declaring it where the callback runs " +
    'buries it: move artifact.<kind>("<id>", spec) to the head of the script and keep only ' +
    'report(item, "<id>") in the callback.',
  conditional:
    "a preset artifact declared inside a conditional branch: hoist it to the top level and declare " +
    "it once. The card should exist from the moment the run starts (it is legitimately empty until " +
    "the first tagged report arrives), and a declaration that may or may not have run is a card " +
    "that may or may not exist. Declare it unconditionally and let the branch decide what to report.",
  loop:
    "a preset artifact declared inside a loop: hoist it to the top level and declare it once. " +
    "A preset is declared once and fed many times — the loop body is where report(item, \"<id>\") " +
    "belongs, not the declaration. Re-declaring the same spec is a no-op, but re-declaring it with " +
    "a different spec fails the whole run, so the loop is the wrong place for it either way.",
};

const NON_LITERAL_ID_MESSAGE =
  "an artifact id must be a compile-time string literal (\"report\" or a no-substitution template): " +
  "the set of artifacts a run can publish is fixed when the script is submitted, so it can be listed " +
  "before anything runs. Write the id inline; put the runtime value in the title instead " +
  '(artifact.file("report", path, { title: `Report for ${name}` })).';

const EMPTY_ID_MESSAGE =
  "an artifact id must not be empty: it is the identity the card, the version history and the " +
  'report tag all key off. Give it a short stable name ("book", "perf", "coverage").';

/**
 * Collect artifact lists and diagnostics. Non-empty diagnostics means the script cannot be submitted (`analyzeWorkflowScript` and world.run/phase/
 * Compilation-time rules for actor names apply).
 */
export function collectArtifactDeclarations(
  workflow: WorkflowProgram,
  table: SiteTable,
): ArtifactDeclarations {
  const diagnostics: CompileDiagnostic[] = [];
  const push = (code: number, loc: ScriptLoc, message: string): void => {
    diagnostics.push({ code, column: loc.column, line: loc.line, message });
  };
  const locOf = (node: ts.Node): ScriptLoc =>
    workflow.toScriptLoc(node.getStart(workflow.scriptFile));

  const body = findWorkflowBody(workflow.scriptFile);
  /** Blank function bodies have been completed: not callbacks, hoisting diagnostics see through them (see {@link hoistingContextOf}). */
  const holeBodies = new Set<ts.Node>(table.holes.flatMap((hole) => hole.body ?? []));
  /** id → the first site that uses it (used to refer to the previous site when there is a type conflict). */
  const claimed = new Map<string, ArtifactSite>();
  /** The first site with literal `primary: true` is written; the second one with a different id is 9009. */
  let primaryClaim: { id: string; site: ArtifactSite } | undefined;
  const declared: DeclaredArtifact[] = [];

  for (const site of table.artifacts) {
    // The diagnosis of id falls on the expression that caused the problem (return to the site location in absence, the same as world-run's processing:
    // Numeric errors are blocked first by type checking, but diagnostic collection should not rely on that inference).
    const idLoc = site.artifactIdExpr === undefined ? site.loc : locOf(site.artifactIdExpr);
    if (site.artifactId === undefined) {
      push(ARTIFACT_DECLARATION_CODE, idLoc, NON_LITERAL_ID_MESSAGE);
      continue;
    }
    const id = site.artifactId;
    if (id === "") {
      push(ARTIFACT_DECLARATION_CODE, idLoc, EMPTY_ID_MESSAGE);
      continue;
    }
    if (id.length > ARTIFACT_CAPS.maxIdLength) {
      push(
        ARTIFACT_DECLARATION_CODE,
        idLoc,
        `artifact id "${id}" is ${id.length} characters; the limit is ${ARTIFACT_CAPS.maxIdLength}. ` +
          "The id is a key, not a description — put the prose in the title.",
      );
      continue;
    }
    if (!ARTIFACT_ID_PATTERN.test(id)) {
      push(
        ARTIFACT_DECLARATION_CODE,
        idLoc,
        `artifact id "${id}" contains characters outside [A-Za-z0-9_.-]. The id is carried verbatim ` +
          "through the journal, the artifact store and the side pane, so it is restricted to " +
          'characters that need no escaping anywhere ("build-log", "perf.p95").',
      );
      continue;
    }

    // Reuse across member categories (diagnosis 4): The diagnosis falls in the last place - the category that appears first is the established fact.
    const first = claimed.get(id);
    if (first === undefined) {
      claimed.set(id, site);
      declared.push({ id, kind: site.op });
    } else if (first.op !== site.op) {
      push(
        ARTIFACT_DECLARATION_CODE,
        site.loc,
        `artifact id "${id}" is used with two different kinds: artifact.${first.op} on line ` +
          `${first.loc.line} and artifact.${site.op} here. Within one run an id belongs to exactly ` +
          "one kind — publishing it again is what mints the next VERSION, and a version cannot " +
          "change what the thing is. Give this one its own id.",
      );
    }

    // Unique deliverable (9009): The diagnosis falls on the `primary` attribute of the last place - the one marked first is the existing fact.
    const primaryNode = primaryLiteralOf(site);
    if (primaryNode !== undefined) {
      if (primaryClaim === undefined) primaryClaim = { id, site };
      else if (primaryClaim.id !== id) {
        push(
          ARTIFACT_PRIMARY_CONFLICT_CODE,
          locOf(primaryNode),
          `artifact "${id}" is marked primary, but "${primaryClaim.id}" already is (artifact.` +
            `${primaryClaim.site.op} on line ${primaryClaim.site.loc.line}). A run has one ` +
            "deliverable — the card and the run pane lead with it. Drop primary from one of them, " +
            "or publish this content as a new version of the other id.",
        );
      }
    }

    // Improved diagnostics (exclusive to preset families): Content members **often** appear in loops/conditions where they should (one release per round,
    // Make up a new edition if it fails), so this clause must not be extended to that family.
    if (isArtifactPresetOp(site.op)) {
      const context = hoistingContextOf(site.call, body, holeBodies);
      if (context !== undefined) {
        push(ARTIFACT_HOISTING_CODE, site.loc, HOISTING_MESSAGE[context]);
      }
    }
  }

  // The declared **preset** id (the legal target set of the tag) and the content id are separated into two tables: the tag pointing to the content id has a dedicated
  // A piece of copywriting (it's not "there is no such thing", but "this thing has no data surface").
  const presetIds = declared.filter((entry) => isArtifactPresetOp(entry.kind)).map((e) => e.id);
  const contentIds = new Set(
    declared.filter((entry) => !isArtifactPresetOp(entry.kind)).map((e) => e.id),
  );

  for (const site of table.reports) {
    if (site.artifactIdExpr === undefined) continue; // Unlabeled reports continue as usual
    const tagLoc = locOf(site.artifactIdExpr);
    if (site.artifactId === undefined) {
      push(
        ARTIFACT_DECLARATION_CODE,
        tagLoc,
        "report()'s artifact tag must be a compile-time string literal naming a preset artifact " +
          "declared in this script: the tag is how an item finds its dashboard, and a tag that only " +
          "exists at run time cannot be checked against the declarations. Write the id inline.",
      );
      continue;
    }
    const tag = site.artifactId;
    if (presetIds.includes(tag)) continue;
    if (contentIds.has(tag)) {
      push(
        ARTIFACT_DECLARATION_CODE,
        tagLoc,
        `report()'s tag "${tag}" names a file/markdown artifact, which holds content rather than a ` +
          "stream of items — there is nothing for this item to become. Tag the item with a preset " +
          "artifact (chart / table / metrics / board), or drop the tag and let the item go to the " +
          "run's Results.",
      );
      continue;
    }
    push(
      ARTIFACT_DECLARATION_CODE,
      tagLoc,
      `report()'s tag "${tag}" names no preset artifact declared in this script${describePresets(presetIds)}. ` +
        'Declare it first — artifact.chart("' +
        tag +
        '", { x, y }) at the top of the script — or drop the tag.',
    );
  }

  return { declaredArtifacts: sortDeclared(declared), diagnostics };
}

/**
 * The property whose literal literal is `primary: true` in the site opts/spec actual parameter; no, not an object literal, not
 * None of the literal `true` (calculated, expanded) - that half is left to the engine.
 */
function primaryLiteralOf(site: ArtifactSite): ts.Node | undefined {
  const arg = site.call.arguments[isArtifactPresetOp(site.op) ? 1 : 2];
  if (arg === undefined || !ts.isObjectLiteralExpression(arg)) return undefined;
  for (const property of arg.properties) {
    if (!ts.isPropertyAssignment(property)) continue;
    const name = property.name;
    const key = ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined;
    if (key !== "primary") continue;
    return property.initializer.kind === ts.SyntaxKind.TrueKeyword ? property : undefined;
  }
  return undefined;
}

/** The tail of "The declared presets are:..."; when there is none, it is more straightforward. */
function describePresets(presetIds: readonly string[]): string {
  if (presetIds.length === 0) return " (this script declares no preset artifacts at all)";
  return ` (declared presets: ${[...presetIds].sort().map((id) => `"${id}"`).join(", ")})`;
}

/** Remove duplicates (only one entry with the same id and type remains), in dictionary order by id. */
function sortDeclared(declared: readonly DeclaredArtifact[]): DeclaredArtifact[] {
  const seen = new Set<string>();
  const unique: DeclaredArtifact[] = [];
  for (const entry of declared) {
    const key = `${entry.id} ${entry.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(entry);
  }
  return unique.sort((a, b) => (a.id === b.id ? a.kind.localeCompare(b.kind) : a.id < b.id ? -1 : 1));
}

/**
 * The call is **lexically** in a position that it shouldn't be in, from the call outward to the script body; if it is not the case, it is undefined.
 * Report the innermost one: it is closest to the line the author wants to change and has the most specific copy.
 *
 * Deliberately **not** count ordinary function declarations as callbacks: `function setup() { artifact.chart(...) }` followed by once
 * `setup()` is a legal top-level declaration, just written differently. Arrow functions and function expressions are almost always callbacks
 * (`.map(...)`, `.then(...)`), so they count. The trade-off is that "it is declared in a named helper, and the helper is
 * "Loop call" is a false negative - that is the direction of false negatives, which is consistent with the conservative orientation of this module (the engine's
 * `ArtifactRedeclared` is still in the dark).
 *
 * The function body (`holeBodies`) that has been filled in the blank is not counted as a callback: it is placed at the position of the blank, and is run once every time it is reached.
 * The surrounding statements are of the same level, so see through it here and continue to look outside - leaving it blank will still report when you stay in the loop/branch.
 * Reason for repair (actual test on 2026-09-29 testfield): Previously, all arrows were considered callbacks, and the complements happened to be arrows, so there was no one
 * To complete the statement board that can be written for it, the main agent can only give up.
 */
function hoistingContextOf(
  call: ts.CallExpression,
  body: ts.Block,
  holeBodies: ReadonlySet<ts.Node>,
): HoistingContext | undefined {
  let child: ts.Node = call;
  for (let node: ts.Node | undefined = call.parent; node !== undefined; node = node.parent) {
    if (node === body) return undefined;
    if (holeBodies.has(node)) {
      child = node;
      continue;
    }
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isMethodDeclaration(node)) {
      return "callback";
    }
    if (
      ts.isForStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node)
    ) {
      return "loop";
    }
    // if / ternary: Only **branch** counts the conditional position, the conditional expression itself does not count - `if (artifact.chart(...))`
    // The problem with unconditional evaluation is something else (void is used as a condition) and should not be discussed in this article.
    if (ts.isIfStatement(node) && (node.thenStatement === child || node.elseStatement === child)) {
      return "conditional";
    }
    if (ts.isConditionalExpression(node) && (node.whenTrue === child || node.whenFalse === child)) {
      return "conditional";
    }
    if (ts.isCaseClause(node) || ts.isDefaultClause(node)) return "conditional";
    child = node;
  }
  return undefined;
}
