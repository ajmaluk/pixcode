import ts from "typescript";
import { FACADE_FILE_NAME } from "./dts.js";

/**
 * world-read registry:
 * **(facade container, member) → the only true source of op**. One table, three consumers - site collection of `analysis/sites.ts`,
 * `analysis/facade-misuse.ts` facade-siting diagnostics, `lowering/lower.ts` rewrites - so adding one
 * The world-read primitive is **add a line**, and the consumer does not change a line.
 *
 * ————————————————————————————————————————————————————————————————
 * Why must the key be declared with **container** instead of just the member name?
 * ————————————————————————————————————————————————————————————————
 * `git.log` conflicts with the top-level `log()`. There are only two outcomes for naked name collections: mint one for every progress message
 * world-read site, or throw away the `git.log` site entirely - and without the site's facade call, there is no journal
 * key, exactly facade-siting The kind of unreliability that rules exist to guard against.facade Identity has long been elsewhere
 * **According to the declaration** (misuse pass parses the symbol of callee, not its spelling), so here we just put the same
 * Rules are used consistently rather than adding new rules.
 *
 * The op union type is deduced from the table (see {@link WorldReadOp}): adding a new row expands the op vocabulary of Boundary A,
 * There's no need to change one more type declaration - that's a common starting point for the second truth.
 */

/** One row in the registry: a member on the facade container, mapped to an op in Boundary A. */
interface WorldReadRow {
  /** The name of the facade container in which this member is declared (`files` of `declare const files: {...}`). */
  readonly container: string;
  /** Member name on the container (`glob` of `files.glob`). */
  readonly member: string;
  /** The op name of Boundary A. Does not have to be the same as the member name: `git.log` → `"git-log"`. */
  readonly op: string;
}

/**
 * world-read registry. Add primitive = add a line.
 *
 * That line of `git.log` is the reason for the existence of this table: its member names collide with the top-level `log()`, and the keys here are containers,
 * So the two never meet (see top of this module).
 */
export const WORLD_READ_REGISTRY = [
  { container: "files", member: "glob", op: "glob" },
  { container: "files", member: "read", op: "read" },
  { container: "files", member: "grep", op: "grep" },
  { container: "git", member: "changedFiles", op: "git-changed-files" },
  { container: "git", member: "diff", op: "git-diff" },
  { container: "git", member: "status", op: "git-status" },
  { container: "git", member: "log", op: "git-log" },
  // world.run: journal-based command execution. The same table, the same set
  // Mechanism - The difference between "read" and "effect" lies in the authorization aspect (compile-time literal cmd + confirmation window) and journal
  // Node type (world-run), not site identity.
  { container: "world", member: "run", op: "run" },
] as const satisfies readonly WorldReadRow[];

/**
 * World read operations (read-only, journalable). It is derived from the registry, so adding a line expands the op vocabulary.
 * Boundary A's `worldRead(siteId, op, args)` and journal's `inputHash({op, args})` both use it.
 */
export type WorldReadOp = (typeof WORLD_READ_REGISTRY)[number]["op"];

/**
 * Artifact registry: six members of the container `artifact`
 * → Six ops of Boundary A. The same shape as the world-read registry but in separate tables. This is intentional:
 *
 * world-read Each row of the table eventually falls into `driver.executeWorldRead`, the semantics is "read"; the two families of the product
 * One is the effect of writing a store (`publishArtifact`), and the other is nothing more than a driver (`declareArtifact`). put them
 * Mixed into the same table, misuse / lowering / world-read branches in the three engines will all have a "unless it is actually
 * "Product" bifurcation - and those three places are exactly the places where no changes should be made when adding primitives.
 *
 * ⚠ Terminology: The artifact here is a **user surface product**, not a top-level return value within the engine.
 */
export interface ArtifactRow {
  /** Declare the facade container name of this member (always `artifact`). */
  readonly container: "artifact";
  /** The member name on the container. */
  readonly member: string;
  /** The op name of Boundary A (same as the member name - product members do not have a name collision history like `git.log`). */
  readonly op: string;
  /**
   * member family. `content` is an effect (async, via driver, rejectable), `preset` is a declaration (synchronous void,
   * without driver). The family determines whether lowering is rewritten as `publishArtifact` or `declareArtifact`,
   * It also determines whether to reject or failRun the node that exceeds the limit, so it must live in the same row as op, instead of being judged once in three places.
   */
  readonly family: "content" | "preset";
}

/** Product registry. Add a product category = add a row. */
export const ARTIFACT_REGISTRY = [
  { container: "artifact", member: "file", op: "file", family: "content" },
  { container: "artifact", member: "markdown", op: "markdown", family: "content" },
  { container: "artifact", member: "chart", op: "chart", family: "preset" },
  { container: "artifact", member: "table", op: "table", family: "preset" },
  { container: "artifact", member: "metrics", op: "metrics", family: "preset" },
  { container: "artifact", member: "board", op: "board", family: "preset" },
] as const satisfies readonly ArtifactRow[];

/** All products op (six members). It is derived from the registry, so adding a line expands the vocabulary. */
export type ArtifactOp = (typeof ARTIFACT_REGISTRY)[number]["op"];

/** The op of the content member (effect: async, via driver, returns `ArtifactRef`). */
export type ArtifactContentOp = Extract<
  (typeof ARTIFACT_REGISTRY)[number],
  { family: "content" }
>["op"];

/** The op of the preset member (declaration: synchronized void, without driver). */
export type ArtifactPresetOp = Extract<
  (typeof ARTIFACT_REGISTRY)[number],
  { family: "preset" }
>["op"];

/**
 * Registry query: (container, member) → product row. Non-product members return undefined.
 *
 * Returns the literal type of the table element (instead of the widened {@link ArtifactRow}): the union of `op` and `family`
 * The types are all deduced from this table. Broadening them once is equivalent to returning them to `string`, and the site table and lowering will follow.
 * Loss of allocation basis.
 */
function artifactRow(
  container: string | undefined,
  member: string,
): (typeof ARTIFACT_REGISTRY)[number] | undefined {
  if (container === undefined) return undefined;
  return ARTIFACT_REGISTRY.find((row) => row.container === container && row.member === member);
}

/** The product line parsed by a facade symbol (determined by the declaration container), non-product members are undefined. */
export function artifactRowOfSymbol(
  symbol: ts.Symbol | undefined,
): (typeof ARTIFACT_REGISTRY)[number] | undefined {
  const member = facadeMemberOf(symbol);
  if (member === undefined) return undefined;
  return artifactRow(member.container, member.member);
}

/** Which family a certain product op belongs to. op is derived from the registry, so there must be a hit here. */
export function artifactFamilyOf(op: ArtifactOp): "content" | "preset" {
  const row = ARTIFACT_REGISTRY.find((candidate) => candidate.op === op);
  if (row === undefined) throw new Error(`unknown artifact op: ${op}`);
  return row.family;
}

/** Whether the op is a preset member (declaration family). Both the engine and the analyzer dispatch two completely different paths according to it. */
export function isArtifactPresetOp(op: string): op is ArtifactPresetOp {
  return ARTIFACT_REGISTRY.some((row) => row.op === op && row.family === "preset");
}

/**
 * The container where `ask` is located: is not world-read, but is also a facade member of the **generated site**, so facade-siting
 * The rules also govern it (only direct calls are allowed). Put here so that there is only one list of "which members generated the site".
 */
const ASK_MEMBER = { container: "Agent", member: "ask" } as const;

/**
 * Those in the top-level facade function that generate the site (without containers). `log` does not generate sites, so it is not included here. `hole` here: leave blank
 * There is a site id (name key `hole#<hash>`) and host call (docs/dynamic-workflow/authoring.md "Holes"), and the identity is also
 * **Declaration file** Determination - the script's own `hole` function is someone else's function.
 */
const SITE_PRODUCING_FUNCTIONS = ["agent", "report", "hole"] as const;

/**
 * The facade function name of the top-level generated site. The bare callee branch of `sites.ts` dispatches from it, so "which top-level function
 * There is only one list for creating a site.
 *
 * `report` is here and `log` is not. The difference between the two is not the severity but whether there is a journal key:
 * There is a row of `dwf_node` in report (replay by site × ordinal to remove duplicates), so the facade-siting rule
 * (direct calls only) must be constrained - a report call without a site is a journal record without a key.
 * `log` has no site, so there is nothing to be destroyed by aliasing.
 */
type SiteProducingFunction = (typeof SITE_PRODUCING_FUNCTIONS)[number];

/**
 * The **top-level function** of the generated site resolved by a facade symbol (determined by declaration: the container must be absent).
 * Non-facade symbols, facade container members, and top-level functions that do not generate sites, such as `log`, all return undefined.
 */
export function siteProducingFunctionOfSymbol(
  symbol: ts.Symbol | undefined,
): SiteProducingFunction | undefined {
  const member = facadeMemberOf(symbol);
  if (member === undefined || member.container !== undefined) return undefined;
  return SITE_PRODUCING_FUNCTIONS.find((name) => name === member.member);
}

/**
 * The **display mark** in the top-level facade function: has facade identity, but does not generate a site. Currently there is only `phase`.
 *
 * Why is it not in {@link SITE_PRODUCING_FUNCTIONS} but in its own column: That list answers
 * "Which top-level function generates the site", and `phase` has no site id, no journal line, no host call——
 * lowering it directly to `void 0`. Mixing it into the list of generated sites will cause pass 2 of facade-misuse ("generating the site but not being sited".
 * Direct call "") rejects every legal `phase("gate")`.
 *
 * It is still a facade function declaration, so alias escapes (`const p = phase`) are still subject to facade-misuse
 * pass 1 rejects - lowering so you can safely erase by node identity.
 */
const MARKER_FUNCTIONS = ["phase"] as const;

/** Top-level display tag facade function name. Deduced from {@link MARKER_FUNCTIONS}, adding a mark means adding a line. */
type MarkerFunction = (typeof MARKER_FUNCTIONS)[number];

/**
 * The **display mark** top-level function parsed by a facade symbol (determined by declaration: the container must be absent),
 * If not marked, it is undefined. Identical to {@link siteProducingFunctionOfSymbol}, deliberately different expressions.
 */
export function markerFunctionOfSymbol(
  symbol: ts.Symbol | undefined,
): MarkerFunction | undefined {
  const member = facadeMemberOf(symbol);
  if (member === undefined || member.container !== undefined) return undefined;
  return MARKER_FUNCTIONS.find((name) => name === member.member);
}

/**
 * Those **pure value constructs** in the top-level facade function: have facade identity, but do not generate sites, but only hosts. Currently there are only
 * `model` (docs/dynamic-workflow/authoring.md "Choosing a model per subagent").
 *
 * `ModelRef` only lives within the type system: at runtime it is the model name string itself, so lowering `model("x")`
 * Enter the actual parameter `"x"`, and there is neither `__host.model` nor journal line in the sandbox. The same reason as `phase` separates
 * {@link MARKER_FUNCTIONS}: It does not generate sites. Mixing into the list of generated sites will cause pass 2 of facade-misuse to be rejected.
 * Every legal call; it's still a facade function declaration, so alias escapes (`const m = model`) are still rejected by pass 1,
 * lowering so you can safely erase by node identity.
 */
const VALUE_FUNCTIONS = ["model"] as const;

/** Top-level pure value facade function name. Derived from {@link VALUE_FUNCTIONS}. */
type ValueFunction = (typeof VALUE_FUNCTIONS)[number];

/** The pure value top-level function parsed by a facade symbol (determined by declaration: the container must be absent), otherwise it is undefined. */
export function valueFunctionOfSymbol(symbol: ts.Symbol | undefined): ValueFunction | undefined {
  const member = facadeMemberOf(symbol);
  if (member === undefined || member.container !== undefined) return undefined;
  return VALUE_FUNCTIONS.find((name) => name === member.member);
}

/**
 * Facade member name of all generated sites (world-read member + `ask`). **Nude name** list, only available for
 * The two-stage determination of "first selecting candidates by name, and then verifying identity by statement" - cannot be used as a basis for identity alone (see the top of this module).
 *
 * After `git.log` is implemented, this collection contains `"log"`**, and the top-level `log()` does not generate a site. This is not a contradiction,
 * Rather, this list is proof of why it can only be used as a candidate key: the identity must be given by (container, member) or declaration resolution,
 * The name itself cannot answer the question. The only property that is still relied upon is that no two facade containers declare members with the same name -
 * Collections do not have containers. Duplicate names will make the name detected by it ambiguous (the diagnostic text of facade-misuse will refer to it).
 */
export const SITE_MEMBER_NAMES: ReadonlySet<string> = new Set<string>([
  ASK_MEMBER.member,
  ...WORLD_READ_REGISTRY.map((row) => row.member),
  ...ARTIFACT_REGISTRY.map((row) => row.member),
]);

/**
 * Registry query: (container, member) → op. Never hit when the container is undefined (top-level function) - world-read
 * Always hung on the facade container object.
 */
export function worldReadOp(
  container: string | undefined,
  member: string,
): WorldReadOp | undefined {
  if (container === undefined) return undefined;
  return WORLD_READ_REGISTRY.find((row) => row.container === container && row.member === member)
    ?.op;
}

/**
 * (container, member) Whether to call the facade of the production site (world-read, product, `Agent.ask`, or top-level
 * `agent`/`report`).
 *
 * Artifact members are here for the same reason as `report`: they have journal keys (`artifact#N` × ordinal),
 * A release without a site is a single journal entry without a key - that's what the facade-siting rule is designed to prevent.
 */
export function isSiteProducing(container: string | undefined, member: string): boolean {
  if (container === undefined) return SITE_PRODUCING_FUNCTIONS.some((name) => name === member);
  if (container === ASK_MEMBER.container && member === ASK_MEMBER.member) return true;
  if (artifactRow(container, member) !== undefined) return true;
  return worldReadOp(container, member) !== undefined;
}

/**
 * The **container name** to which a facade declaration belongs: `glob` → `"files"` of `declare const files: { glob(...) }`,
 * `declare interface Agent { ask(...) }` of `ask` → `"Agent"`, top-level `declare function agent()` →
 * undefined (no container).
 *
 * Implementation: The declaration of a member is a method/property signature in the type literal/interface body, and we go up accordingly
 * VariableDeclaration (const container) or InterfaceDeclaration / TypeAliasDeclaration (named type container)
 * Give it a name. Only declarations falling in facade `.d.ts` will be recognized - script-customized members with the same name will be undefined.
 */
export function facadeContainerOf(declaration: ts.Node | undefined): string | undefined {
  if (declaration === undefined) return undefined;
  if (declaration.getSourceFile().fileName !== FACADE_FILE_NAME) return undefined;
  for (let node: ts.Node | undefined = declaration.parent; node !== undefined; node = node.parent) {
    if (ts.isVariableDeclaration(node)) {
      return ts.isIdentifier(node.name) ? node.name.text : undefined;
    }
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return node.name.text;
    if (ts.isSourceFile(node)) return undefined;
  }
  return undefined;
}

/**
 * The (container, member) identity of a facade symbol. If any declaration of symbol falls within the facade `.d.ts`, it is a hit;
 * Containers are resolved upward from this declaration (top-level facade functions have no containers). non-facade symbol → undefined.
 */
export function facadeMemberOf(
  symbol: ts.Symbol | undefined,
): { container: string | undefined; member: string } | undefined {
  const declaration = symbol?.declarations?.find(
    (decl) => decl.getSourceFile().fileName === FACADE_FILE_NAME,
  );
  if (declaration === undefined || symbol === undefined) return undefined;
  return { container: facadeContainerOf(declaration), member: symbol.name };
}

/** The world-read op parsed by a facade symbol (determined by the declaration container), if it is not world-read, it is undefined. */
export function worldReadOpOfSymbol(symbol: ts.Symbol | undefined): WorldReadOp | undefined {
  const member = facadeMemberOf(symbol);
  if (member === undefined) return undefined;
  return worldReadOp(member.container, member.member);
}
