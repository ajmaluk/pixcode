import ts from "typescript";
import {
  collectDiagnostics,
  createWorkflowProgram,
  WORKFLOW_FUNCTION_NAME,
  type CompileDiagnostic,
  type WorkflowProgram,
} from "../compiler/compile.js";
import { FACADE_FILE_NAME } from "../facade/dts.js";
import { isArtifactPresetOp, type ArtifactOp, type WorldReadOp } from "../facade/registry.js";
import { collectFacadeMisuse } from "../analysis/facade-misuse.js";
import {
  collectSites,
  isFacadeDeclared,
  resolveSymbol,
  type HoleSite,
  type SiteTable,
} from "../analysis/sites.js";
import { collectHoleDiagnostics } from "../analysis/hole-sites.js";
import { lowerHoleCall, printHoleBodies, TRANSPILE_OPTIONS } from "./lower-hole.js";

/**
 * Lowering (instrumentation emit step): Downgrade the workflow script that has been typecheck + analyze clean to a sandbox runnable one
 * **JavaScript**. Two things:
 *
 *   1. Type stripping - the program has been typechecked, here is transpile level type erasure on the same source code.
 *   2. Use the **static site id** in the site table to call stubs for each facade, and rewrite it into `__host.*` of Boundary A:
 *        agent(name, persona)        -> __host.createActor("actor#2", name, persona)
 *        planner.ask<Plan>(text)     -> __host.ask("ask#3", planner, text)
 *        maybe?.ask<Plan>(text)      -> maybe === null || maybe === undefined
 *                                         ? undefined : __host.ask("ask#3", maybe, text)
 *                                       (Short-circuit reservation for optional chains: skip ask,
 *                                        Actual parameters are not evaluated; non-identifier receivers are evaluated once via temporary variables)
 *        files.glob(p) / files.read(p)
 *                                    -> __host.worldRead("world-read#1", "glob", [p])
 *                                       __host.worldRead("world-read#2", "read", [p])
 *        report(x)                   -> __host.report("report#1", x)
 *        report(x, "perf")           -> __host.report("report#1", x, "perf")
 *        artifact.file(id, p, o)     -> __host.publishArtifact("artifact#1", "file", [id, p, o])
 *        artifact.chart(id, spec)    -> __host.declareArtifact("artifact#2", "chart", [id, spec])
 *        log(msg)                    -> __host.log(msg)
 *        phase("gate") -> __host.enterPhase("gate") (no site; the engine only sends one event)
 *        model("GLM-5.3-Flash") -> "GLM-5.3-Flash" (no site, no host call: ModelRef runtime is the name)
 *        channel<T>("facts") -> __host.channel("facts") (no site; queue is constructed within cell)
 *        future(async () => {...}) -> __host.future(async () => {...}) (no site; cell is called immediately)
 *        hole<T>(n, p?, body?)       -> __host.hole("hole#1", n, p ?? void 0, (__src) => eval(__src), body?)
 *                                       (lower-hole.ts; the completed function body is also entered in text form into holeBodies)
 *      Join (Promise.all) and fan-out are ordinary promise mechanisms in the sandbox, not host calls, and are left as they are.
 *
 * ————————————————————————————————————————————————————————————————
 * Output contract (harness contract, the sandbox is responsible for wrapping):
 * ————————————————————————————————————————————————————————————————
 * {@link LoweredWorkflow.code} is the **async function body** of the lowered script: the top-level `await` and the end
 * `return <artifact>` is legal, because harness will wrap it into an async function for execution, in the form
 *
 *     const __run = async (__host) => { <code> };
 *
 * In other words, the only free identifier in code is `__host` (see {@link HOST_BINDING}) - facade
 * `agent` / `log` / `files` / `phase` have all been rewritten, and the globals of the sandbox vm
 * Just provide ES intrinsics plus a `__host`.
 * Schemas never cross sandbox boundaries: the engine checks the schema from the compiled product by site id, and the code does not contain any schema.
 *
 * {@link LoweredWorkflow.siteIds} are all facade site ids being piled, arranged in source code order (asks/
 * actors/world-reads/reports/artifacts; `log`/`phase` does not occupy the site id, so it is not included) - provided
 * The harness with the test asserts "each site id occurs exactly once".
 *
 * Deterministic: printer + transpile are both pure functions, the same input → the same output byte by byte.
 */

/** The harness must be the free identifier of the lowered code binding (the host handle of Boundary A). */
export const HOST_BINDING = "__host";

/**
 * No site, transparently transmitted to the top-level facade function of `__host.<name>(...)` according to the name: `log` (progress narrative),
 * `channel` / `future` (pipeline primitives in the sandbox, docs/dynamic-workflow/authoring.md "Streams").
 * None of them have journal keys, so they are not entered into the site table; the identity is still resolved by checker to facade declaration.
 */
const HOST_PASSTHROUGH_FUNCTIONS: ReadonlySet<string> = new Set(["log", "channel", "future"]);

/** The product of lowering: the JS body input by the sandbox + the site id list generated by piling. */
export interface LoweredWorkflow {
  /** Lowered script's async function body (top-level await / final return are legal; free identifiers are only `__host`). */
  code: string;
  /** Facade site id to be piled, in source code order (excluding log, which has no site id; leave blank and include the site in the function body). */
  siteIds: string[];
  /**
   * Each **completed** blank function body text `(async () => {\n…\n})`, by site id: same transform as the body
   * Print and erase the same set of parameters (execution-engine.md "The text that runs"). Open white space is not among them.
   */
  holeBodies: Record<string, string>;
}

/** Results of {@link lowerWorkflowScript}: isomorphic to analyze - dirty scripts are not degraded, `lowered` is only given on `ok`. */
export interface LowerResult {
  diagnostics: CompileDiagnostic[];
  ok: boolean;
  lowered?: LoweredWorkflow;
}

/** Each facade call registered in the site table is rewritten to what kind of `__host.*` (`phase` has no site id, only a name). */
type SiteEmit =
  | { kind: "actor"; siteId: string }
  | { kind: "artifact"; siteId: string; op: ArtifactOp }
  | { kind: "ask"; siteId: string }
  /** Leave blank: To rewrite, you need to read the three actual parameters of name / prompt / function body, so the entire site (lower-hole.ts) is included. */
  | { kind: "hole"; site: HoleSite }
  /** Stage tag: no site id, only the name with blanks at both ends (the tag with an absent name returns `void 0`). */
  | { kind: "phase"; name: string | undefined }
  | { kind: "report"; siteId: string }
  | { kind: "world-read"; siteId: string; op: WorldReadOp };

/**
 * Convenient entrance: compilation + facade-siting verification + collection site table + downgrade, isomorphic to `analyzeWorkflowScript`.
 * Dirty scripts (typecheck or facade-siting errors) are not downgraded - downgrade only runs on clean programs.
 */
export function lowerWorkflowScript(scriptText: string): LowerResult {
  const workflow = createWorkflowProgram(scriptText);
  const diagnostics = collectDiagnostics(workflow.program);
  if (diagnostics.length > 0) return { diagnostics, ok: false };

  const table = collectSites(workflow);
  // White space rules (9012)and facade-siting Sitting at the same table: one is not equal, or falls behind fan-out Leave the blank space in it and downgrade it.
  // Runtime errors are the same as analyzeWorkflowScript.
  const misuse = [
    ...collectFacadeMisuse(workflow, table),
    ...collectHoleDiagnostics(workflow, table),
  ];
  if (misuse.length > 0) return { diagnostics: misuse, ok: false };

  return { diagnostics, lowered: lowerWorkflow(workflow, table), ok: true };
}

/**
 * Core: Downgrade a clean analyzed workflow to {@link LoweredWorkflow}.
 * Site calls (ask/actor/world-read) are always matched according to **ts.Node identity** (raw call reference held by the site table),
 * Never re-identify by name/shape - that creates a second truth. `log` does not enter the site table, press checker
 * Signature parsing (parsed into facade.d.ts, the same mechanism as sites.ts) identification belongs to identity determination rather than name heuristics.
 */
export function lowerWorkflow(workflow: WorkflowProgram, table: SiteTable): LoweredWorkflow {
  const checker = workflow.program.getTypeChecker();
  const siteMap = buildSiteMap(table);
  // The blank function body (rewritten node) has been completed and printed as holeBodies after the transform is completed.
  const holeBodyNodes = new Map<string, ts.Expression>();

  // First trip: instrumentation. Do transform on the same scriptFile (its node is referenced by the site table),
  // This allows the site table to be hit by node identity; the type has not yet been erased.
  const transformer: ts.TransformerFactory<ts.SourceFile> = (context) => {
    const { factory } = context;
    const hostMember = (name: string): ts.Expression =>
      factory.createPropertyAccessExpression(factory.createIdentifier(HOST_BINDING), name);
    const siteArg = (id: string): ts.Expression => factory.createStringLiteral(id);

    const visit: ts.Visitor = (node) => {
      // `args` and `run` are the only values ​​in the facade rather than callables, so only they undergo identifier-level rewriting:
      // Reading them is not a waiting point, there is no site, and there is no cause and effect diagram. Determine the results of parsing by checker (with the site
      // Identity identity mechanism), so the local `args` / `run` declared by the script itself is resolved to the symbols of the script file and left intact.
      //
      // Deliberately **not** use "inject `const args = ...` in the wrapper function body" instead: declare another one in the user script
      // `args` will become a runtime SyntaxError of repeated declarations, which will be completely invisible at compile time.
      if (
        ts.isIdentifier(node) &&
        FACADE_VALUE_NAMES.has(node.text) &&
        isFacadeValueRead(node, checker)
      ) {
        return hostMember(node.text);
      }
      if (ts.isCallExpression(node)) {
        const emit = siteMap.get(node);
        if (emit !== undefined) return lowerSited(node, emit);
        // Non-site facade calls: log, channel, future (agent/ask/glob/read must be the site and already in siteMap).
        // The three are the same: press checker to resolve to the name recognition declared by the facade, rewrite it into `__host.*` with the same name, and discard the type
        // Actual parameters (`channel<Fact>(...)`), actual parameters are advanced as they are. channel/future is a pure promise mechanism within the sandbox
        // (docs/dynamic-workflow/authoring.md "Streams"), but there is no line and no journal line, so no site ID is required.
        const name = facadeCalleeName(node, checker);
        // model("x") -> "x": `ModelRef` only lives in the type system, it is the name string itself at runtime
        // (docs/dynamic-workflow/authoring.md "Choosing a model per subagent"), the host clicks this
        // The binding table parsed during string search launch. No site, but host; the actual parameter is absent (9010 is blocked first) and returns `void 0`.
        if (name === "model") {
          const arg = node.arguments[0];
          return arg === undefined ? factory.createVoidZero() : visitExpr(arg);
        }
        if (name !== undefined && HOST_PASSTHROUGH_FUNCTIONS.has(name)) {
          return factory.createCallExpression(
            hostMember(name),
            undefined,
            node.arguments.map(visitExpr),
          );
        }
      }
      return ts.visitEachChild(node, visit, context);
    };

    const visitExpr = (expr: ts.Expression): ts.Expression =>
      ts.visitNode(expr, visit) as ts.Expression;

    const lowerSited = (call: ts.CallExpression, emit: SiteEmit): ts.Expression => {
      if (emit.kind === "phase") {
        // phase("gate") -> __host.enterPhase("gate"). The flag is still **no site, no journal line** - it's not a one-step job; but the control flow goes through
        // It needs to be visible to the engine (a `phase-entered` event), otherwise a phase with no nodes in the timeline
        // It's always an empty circle. The name is stripped of both ends and has the same key as the parser casting phase id; the name is absent (non-literal,
        // 9004 Diagnosis should have blocked first) returns `void 0` - free identifier `phase` must not remain in the sandbox.
        const name = emit.name?.trim();
        if (name === undefined || name.length === 0) return factory.createVoidZero();
        return factory.createCallExpression(hostMember("enterPhase"), undefined, [
          factory.createStringLiteral(name),
        ]);
      }
      if (emit.kind === "hole") {
        return lowerHoleCall(
          call,
          emit.site,
          factory,
          hostMember,
          siteArg,
          visitExpr,
          holeBodyNodes,
        );
      }
      if (emit.kind === "actor") {
        // agent(name?, persona?) -> __host.createActor(siteId, name?, persona?)
        return factory.createCallExpression(hostMember("createActor"), undefined, [
          siteArg(emit.siteId),
          ...call.arguments.map(visitExpr),
        ]);
      }
      if (emit.kind === "ask") {
        // receiver.ask<T>(instr) -> __host.ask(siteId, receiver, instr) (discarding type argument <T>).
        // facade-siting guarantees that ask must be directly called by `receiver.ask(...)`, so callee must be an attribute access.
        const access = call.expression as ts.PropertyAccessExpression;
        const receiver = visitExpr(access.expression);
        const loweredAsk = (recv: ts.Expression): ts.Expression =>
          factory.createCallExpression(hostMember("ask"), undefined, [
            siteArg(emit.siteId),
            recv,
            ...call.arguments.map(visitExpr),
          ]);
        if (!ts.isOptionalChain(call)) return loweredAsk(receiver);
        // ask(`p?.ask(x)`, `wrap?.p.ask(x)`) on optional chain cannot be unconditionally rewritten as
        // `__host.ask(siteId, <receiver>, x)` - short circuit to `?.` is discarded. When receiver is nullish
        // The semantics of the author's program is "skip this ask, the entire chain will result in undefined", and the downgraded product carries undefined
        // Called into the engine, it is judged that UnknownActor **fails the entire run** - and only occurs when the optional branch is really empty,
        // It might take an entire long run to burn before it explodes. Rewritten as nullish guard three eyes: the actual parameters are not evaluated when the guard hits.
        // The semantics are consistent with the optional chain primitive; the identifier receiver is read directly (no side effects), and the remaining expressions are hoisted
        // Temporary variables are evaluated exactly once - isomorphic to how tsc itself downgrades optional chains.
        const once = ts.isIdentifier(receiver)
          ? receiver
          : factory.createTempVariable(context.hoistVariableDeclaration);
        const evaluated = once === receiver ? receiver : factory.createAssignment(once, receiver);
        const isNullish = factory.createBinaryExpression(
          factory.createBinaryExpression(
            evaluated,
            factory.createToken(ts.SyntaxKind.EqualsEqualsEqualsToken),
            factory.createNull(),
          ),
          factory.createToken(ts.SyntaxKind.BarBarToken),
          factory.createBinaryExpression(
            once,
            factory.createToken(ts.SyntaxKind.EqualsEqualsEqualsToken),
            factory.createIdentifier("undefined"),
          ),
        );
        return factory.createConditionalExpression(
          isNullish,
          factory.createToken(ts.SyntaxKind.QuestionToken),
          factory.createIdentifier("undefined"),
          factory.createToken(ts.SyntaxKind.ColonToken),
          loweredAsk(once),
        );
      }
      if (emit.kind === "artifact") {
        // artifact.file(id, path, opts)  -> __host.publishArtifact(siteId, "file", [id, path, opts])
        // artifact.chart(id, spec)       -> __host.declareArtifact(siteId, "chart", [id, spec])
        // The two families have the same shape but different names: the names are different because the return types of the two paths are different (promise vs void), and
        // The engine dispatches by method name rather than by op - a script that awaits declarations as effects should be at the type level
        // It is blocked instead of getting an undefined at runtime. Actual participation in world-read is the same as: by position as is
        // Packed into an array, lowering does not look at the op, and does not check the arity (check the return engine and driver).
        const member = isArtifactPresetOp(emit.op) ? "declareArtifact" : "publishArtifact";
        return factory.createCallExpression(hostMember(member), undefined, [
          siteArg(emit.siteId),
          factory.createStringLiteral(emit.op),
          factory.createArrayLiteralExpression(call.arguments.map(visitExpr)),
        ]);
      }
      if (emit.kind === "report") {
        // report(item, artifactId?) -> __host.report(siteId, item, artifactId?)
        // report goes to **site mapping** instead of the following log path identified by checker name: it is
        // There is a site (journal press site × ordinal to remove duplicate replay), but the site identity is only in the site table.
        return factory.createCallExpression(hostMember("report"), undefined, [
          siteArg(emit.siteId),
          ...call.arguments.map(visitExpr),
        ]);
      }
      // files.glob(arg)/files.read(arg) -> __host.worldRead(siteId, op, [arg])
      // The actual parameters are packed into the array literal **as is according to position**: lowering does not look at the op, does not look at the arity, and does not do any verification. The arity and actual parameter verification of each op belong to the driver,
      // So adding a world-read primitive is zero change in this pass.
      return factory.createCallExpression(hostMember("worldRead"), undefined, [
        siteArg(emit.siteId),
        factory.createStringLiteral(emit.op),
        factory.createArrayLiteralExpression(call.arguments.map(visitExpr)),
      ]);
    };

    return (sourceFile) => ts.visitNode(sourceFile, visit) as ts.SourceFile;
  };

  const result = ts.transform(workflow.scriptFile, [transformer]);
  const transformed = result.transformed[0];
  if (transformed === undefined) throw new Error("lowering: transform produced no source file");

  // Only take the function body statement of __workflowScript__ (wrapper/facade/export will not enter lowered code).
  const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed, removeComments: false });
  const instrumented = workflowBody(transformed)
    .map((statement) => printer.printNode(ts.EmitHint.Unspecified, statement, transformed))
    .join("\n");
  const holeBodies = printHoleBodies(holeBodyNodes, printer, transformed);
  result.dispose();

  // Second pass: type erasure. At this point, the piling has been completed and the node identity is no longer needed, so transpile-level erasure of the text can be done.
  const code = ts.transpileModule(instrumented, {
    compilerOptions: TRANSPILE_OPTIONS,
    reportDiagnostics: false,
  }).outputText;

  return { code, holeBodies, siteIds: sourceOrderSiteIds(table) };
}

/**
 * The four types of site calls + phase tags in the site table are built into the `ts.CallExpression -> SiteEmit` mapping
 * (match by node identity). phase goes through this table to get the node identity and name - it does not have a site id, so
 * Neither does {@link sourceOrderSiteIds}.
 */
function buildSiteMap(table: SiteTable): Map<ts.CallExpression, SiteEmit> {
  const map = new Map<ts.CallExpression, SiteEmit>();
  for (const site of table.actors) map.set(site.call, { kind: "actor", siteId: site.id });
  for (const site of table.artifacts) {
    map.set(site.call, { kind: "artifact", op: site.op, siteId: site.id });
  }
  for (const site of table.asks) map.set(site.call, { kind: "ask", siteId: site.id });
  for (const site of table.holes) map.set(site.call, { kind: "hole", site });
  for (const marker of table.phases) map.set(marker.call, { kind: "phase", name: marker.name });
  for (const site of table.reports) map.set(site.call, { kind: "report", siteId: site.id });
  for (const site of table.worldReads) {
    map.set(site.call, { kind: "world-read", op: site.op, siteId: site.id });
  }
  return map;
}

/** Site ids to be staked, in source code order (global `order` discovery order of the site table). */
function sourceOrderSiteIds(table: SiteTable): string[] {
  const sited = [
    ...table.actors,
    ...table.artifacts,
    ...table.asks,
    ...table.holes,
    ...table.reports,
    ...table.worldReads,
  ];
  return sited.sort((a, b) => a.order - b.order).map((site) => site.id);
}

/** Position the __workflowScript__ function body statement after transform (same shape as findWorkflowBody of sites.ts). */
function workflowBody(sourceFile: ts.SourceFile): ts.NodeArray<ts.Statement> {
  for (const statement of sourceFile.statements) {
    if (
      ts.isFunctionDeclaration(statement) &&
      statement.name?.text === WORKFLOW_FUNCTION_NAME &&
      statement.body !== undefined
    ) {
      return statement.body.statements;
    }
  }
  throw new Error(`lowering: ${WORKFLOW_FUNCTION_NAME} not found in transformed source`);
}

/**
 * Call the resolved facade callable name (take the declaration of resolved signature and fall within facade .d.ts),
 * Otherwise undefined. The same idea as the private facadeCalleeName of sites.ts - judged by the identity declared by the signature,
 * Rather than the spelling of a callee expression, calculated member access (`files["read"](x)`) can also be resolved to the facade method.
 * This module only uses it to recognize log: the site class facade call has hit siteMap first and returned, and will not go here.
 */

/** Values ​​in the facade (non-callables): the sandbox hangs them in members with the same name on `__host`. */
const FACADE_VALUE_NAMES: ReadonlySet<string> = new Set(["args", "run"]);

/**
 * True iff this `args` / `run` identifier is a READ of the facade global (not a shadowing
 * local, not a property name, not a declaration site).
 *
 * Identity comes from the checker, exactly as facade call sites do: a script that writes
 * its own `const args = ...` resolves to a symbol declared in the script file, so it is
 * left alone and keeps shadowing benignly. The syntactic guards below are for positions
 * where an identifier is not a value read at all — `x.args`, `{ args: 1 }`, the `run` in
 * `world.run`, and the name in `const args = ...` — where rewriting would produce nonsense
 * like `{ __host.args: 1 }`.
 */
function isFacadeValueRead(node: ts.Identifier, checker: ts.TypeChecker): boolean {
  const parent = node.parent as ts.Node | undefined;
  if (parent !== undefined) {
    if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false;
    if (ts.isQualifiedName(parent) && parent.right === node) return false;
    if (
      (ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent)) &&
      parent.name === node
    ) {
      return false;
    }
    if (ts.isShorthandPropertyAssignment(parent) && parent.name === node) return false;
    if (ts.isBindingElement(parent) && parent.propertyName === node) return false;
    // Declaration bit (`const args = ...`, parameter name, import name): That is creating a binding, not reading the facade.
    if (
      (ts.isVariableDeclaration(parent) ||
        ts.isParameter(parent) ||
        ts.isBindingElement(parent) ||
        ts.isFunctionDeclaration(parent) ||
        ts.isClassDeclaration(parent)) &&
      parent.name === node
    ) {
      return false;
    }
  }
  return isFacadeDeclared(resolveSymbol(node, checker));
}

function facadeCalleeName(call: ts.CallExpression, checker: ts.TypeChecker): string | undefined {
  const declaration = checker.getResolvedSignature(call)?.declaration;
  if (declaration === undefined || declaration.getSourceFile().fileName !== FACADE_FILE_NAME) {
    return undefined;
  }
  const name = (declaration as ts.FunctionDeclaration | ts.MethodSignature).name;
  return name !== undefined && ts.isIdentifier(name) ? name.text : undefined;
}
