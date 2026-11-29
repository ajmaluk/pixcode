# Embedded Search Branch Implementation Plan

> For agentic workers: REQUIRED SKILL: Use superpowers: executing-plans to execute this plan step-by-step.

> 2026-06-25 Revisions: PixCode Default enabled embeddedsearch lanch (embedededed search gate and Bash is available). provider-visible (b) Evidence of the test of the Embedded Blanch contract; direct Glob/Grep Short description is verified separately.

> 2026-06-25 Interim running time strategy: provider-visible Embedded Blanch continues to default on, but Bash Executive Level does not inject `find()` / `grep()` prelude. Models will still be seen and prioritized in Bash `find` / `grep`, the actual command depends first on the user ' s local shell environment; If CMD or without command, the first round of Bash error feedback to the model for adaptation. Prelude Builder, Backend type and adapter support code maintained, followed by switch recovery.

## Objective

Will PixCode I'm sorry, main ant. Agent/Explore subagent, Glob/Grep Tool Description, and Bash `find`/`grep` **embedded branch**.

The current default lineline is EMbededed search brancy:

1. provider-visible Layer: Default does not expose to the model `Glob` / `Grep` direct tools.
2. Bash prompt: Default no more hints to avoid running directly with Bash `find` / `grep`.
3. Plan Prompt: Default use `find`/Glob, `grep`/Grep, and Read.
4. Runtime Layer: Embedded search `find()` / `grep()` Prelude, local user-dependent first `find` / `grep`.

## Embedded search brancy target behavior

- Embedded search date; Local angent entrance etc. non-default scenes can be closed.
- When Gate opens and Bash is available:
  - Use the system system system model evaluation framework `find` / `grep` via Bash tool.
  - Explore program with Bash `find` / `grep` Guidance.
  - Avoid list of Bashir program no longer requires avoidance `find` / `grep`.
  - Bash Injected at Initialization `find` / `grep` funaction, executed by embedded search backend (bundled pattern) `bfs` / `ugrep`).
  - `grep` Function, go. `ugrep -G --ignore-files --hidden -I`, and by default exclude `.git/.svn/.hg/.bzr/.jj/.sl`.
  - `grep` Yes, I did. `-*-filter*`,`-*-pager*`,`-*-view*`,`-*-format-open*`,`-*-config*`,`---*`,`-@*`,`-*-save-config*` Clockback System `grep "$@"`.
  - `find` / `grep` Function fallsback to system commands when in-house binary is not enforceable.
- Windows/Git Bash branch:
  - Still requests POSIX Shell semantics, no. CMD Injection `find()` / `grep()` function.
  - Git Bash/MSYS/Cygwin Down `find` / `grep` Function `ARGV0=... "<binary>"` Form call, no dependent Linux/macOS It's... `exec -a`.
  - Shell snapshot converts Windows host paths to Git Bash paths, for example `C:\repo` -> `/c/repo`, and filter the Git Bash generated automatically `winpty` aliases.
- Glob/Grep Tools prompt simple/short subdivision:
  - The default model belongs to the short description branch.
  - This point affects only direct Glob/Grep Tool determination, does not amount to embedded search date.

## First edition to make trade-offs.

The following trade-offs are intended to reduce the cost of realization of Release 1 and allow retention, but must be clearly reflected in the code and test:

- Release 1 not implemented `ARGV0=bfs/ugrep` Self-distribution binary.
  - PixCode Used in version one `internal-cli` Back, back, take over. `find` / `grep`.
  - Structured fact must be called "embed-earch backend, not international search shim.
  - Default provider-visible Embedded search; Model to see and call from Bash `find` / `grep`.
  - Retention `argv0-dispatch` Backend mouth, you can replace the future with a single binary self-distribution. prompt/tool exposure.
  - `internal-cli` Still calling host real `find` / `grep`but `grep` Low-cost defaults will be filled: `-G -I --exclude-dir=.git --exclude-dir=.svn --exclude-dir=.hg --exclude-dir=.bzr --exclude-dir=.jj --exclude-dir=.sl`.
  - `grep` Shell funcing and `internal-cli grep` The above special parameter bypass list must be kept to avoid mixing the default parameter filter/pager/view/config And so on, and so forth.
  - `internal-cli` Do not parse or crop real `find` / `grep` Parameters; In addition to the above-mentioned default parameters and bypass, argv, stdin, stdout, stderr, exit code must be passed transparently.
- Don't do it. provider/source Find a date.
  - No distinction in this target provider/source/variant, harmonization is considered to be enabled.
  - Embedded search brancy The judgement function must receive model information, form reference MCS capability helper.
  - The first issue is judged by global feauty flag short circuits; You can then use the same function to determine whether to enter the embedded search brancy.
  - Do Not Read provider/source to determine if it is enabled.
- Keep direct Glob/Grep Tols of realization.
  - Impeded lanch direct tools.
  - non-embedded/direct branch for global flag closing or non-default downgrades such as Bash unviable, continue to use existing Glob/Grep Tools.

## Global constraints

- Updates/adds the docs before the code is implemented.
- All the new logic should be covered by automated testing. provider-visible prompt/tool Schema and runtime shell rapping.
- No change, UI, no touch. mobile/web Remoterealtime syntax.
- No, I don't. provider/source (a) Determine as variable Gate; Unity is considered enabled within the current target.
- Embedded search brancy has to be judged by a model sensed Capability function, not by prompt/tool Register call point drops judgement.
- The Capability function also receives Bash shell selection, leaving context for subsequent model/time-on-time policy; Current provider-visible Embedded lanch no longer press shell dialact.
- I'm fine. patch-on-patch ..........................................................................................................
- Comments for explanation bug/Reason for variance, in Chinese.
- The following must be implemented before submission:
  - `pnpm --filter @pixcode/core typecheck`
  - `pnpm --filter @pixcode/core lint`
  - `pnpm --filter @pixcode/adapters typecheck`
  - `pnpm --filter @pixcode/adapters lint`
  - Relevant Single Measure

## Provider-Visible Contract boundary

This mission provider-visible The acceptance calibration is the whole of what the model can see in the final request, not just the system formula. The default model embedded brancy must meet the following set of requirements:

1. `tools[]` Default not exposed direct `Glob` / `Grep`.
   - It's the same as the other one. provider-visible toos should not include `Glob` / `Grep`.
   - Explore subagent. provider-visible toos should not include `Glob` / `Grep`.
2. Bash tool defaulted to walk embedded branch.
   - `Avoid using Bash to run ...` does not include `find` / `grep`.
3. Explore policy defaults to embedded branch.
   - Use `Use \`find\` via Bash for broad file pattern matching`.
   - Use `Use \`grep\` via Bash for searching file contents with regex`.
   - Explore allowlist does not contain direct `Glob` / `Grep`.
4. Plan The policy defaulted on the embedded branch.
   - Use `find`, `grep`, and Read Find patterns/conventions.
5. Agent Tool determination defaults do not list direct search tables.
   - Explore description not available `(Tools: Glob, Grep, Read, Bash, WebFetch, WebSearch, TodoWrite)`.
6. Main system framework default does not output Agent/Explore session guidance.
   - The simplisation of embedded brancy does not include these two lines; PixCode Keeps the comment does not output.

This is a temporary strategy. CMD / Legacy shell fallback provider-visible brancy: still hidden direct `Glob` / `Grep`, Bash prompt still allows models `find` / `grep`. Bash prelude; If the local shell does not support these commands, the model is adapted by the first round of Bash error feedback.

## Three-tier framework boundary

This must be done in three layers, avoiding the first edition. `internal-cli` Strategic pollution provider-visible contract:

1. Provider-visible branch capability
   - Using a model sensor function to decide whether to enter embedded search brancy, MCS It's... `evaluateMidConversationSystemCapability`.
   - Control direct Glob/Grep Exposure, Bash policy, Excelle policy, Plan prompt, Agent description, main system guidance.
   - Don't care about the Bash. `find` / `grep` The kind of backend eventually executed.
2. Bash prelude builder
   - Shell funcing:
     ```bash
     find() { ... "$@"; }
     grep() { ... "$@"; }
     ```
   - Received `EmbeddedSearchBackend` No hard code `pixcode __internal-search`.
3. Embedded search backend
   - Used in version one `internal-cli` Reduced costs of realization.
   - Allow future switching to `argv0-dispatch`.
   - Switchback should not affect provider-visible curranch capacity, prompt tests, tool exposure testes, and Bashir handler are mostly wringing.

## Windows Shell Fit Borders

- Git Bash:
  - provider-visible policy can enable embedded brancy.
  - adapter/prelude Converts the absolute path parameter for the backcommand with Windows to the Git Bash path.
  - Now backend is still `internal-cli`; The future will come. `argv0-dispatch` used the same prelude border.
- CMD / legacy shell fallback:
  - Current Not Disable provider-visible embedded branch.
  - No infusion at executive level. POSIX function, directly dependent on the availability of local shell commands.
  - Even if you get it. `bashPrelude` I can't go anywhere. CMD Injection POSIX Function, as a protection against error.
- Not complete at this stage `.sh` (a) File generation; Leave the question alone to the shell. snapshot/prelude Mission.
- (a) Current temporary disablement of Bash injection; CMD / Legacy shell fallback no longer acts provider-visible blancy of the branch, the enforcement layer unification first allows local shell to miss or succeed.

## Documents affected

It is anticipated that new:

- `apps/pixcode-cli/packages/core/src/embedded-search/capability.ts`
- `apps/pixcode-cli/packages/core/tests/runtime-embedded-search-capability.test.ts`
- `apps/pixcode-cli/packages/adapters/src/exec/embedded-search-prelude.ts`
- `apps/pixcode-cli/packages/adapters/tests/embedded-search-prelude.test.ts`
- `apps/pixcode-cli/packages/cli/src/internal-search/embedded-search-cli.ts`
- `apps/pixcode-cli/packages/cli/tests/internal-search.test.ts`

The following changes are envisaged:

- `docs/plan/trajectory/embedded-search-provider-visible.md`
- `apps/pixcode-cli/packages/contracts/src/interfaces/execution.port.ts`
- `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- `apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts`
- `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
- `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
- `apps/pixcode-cli/packages/core/src/tool/types.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/index.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/bash-prompt.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/agent.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/plan-mode-prompts.ts`
- `apps/pixcode-cli/packages/core/src/subagent/explore.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`
- `apps/pixcode-cli/packages/core/tests/context-builder.test.ts`
- `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`
- `apps/pixcode-cli/packages/adapters/src/exec/index.ts`
- `apps/pixcode-cli/packages/adapters/src/exec/cwd-capture.ts`
- `apps/pixcode-cli/packages/cli/src/run.ts`

User Supplement: do not autocommit, do not push, do not stage after the current round is completed; All changes remain in unstaged workspace awaiting review.

## Phase 0: Establishment of pre-realization baselines

### 0.1 Checking the working area status

Implementation:

```bash
git status --short
```

Expectations:

- If a user does not submit a change, the file list is recorded.
- Only the documents listed in this plan will be subsequently modified.

### 0.2 Record the current provider-visible Behaviour

Implementation:

```bash
pnpm --filter @pixcode/core test -- tool-contracts.test.ts context-builder.test.ts
```

Expectations:

- Current test passed.
- If it fails, it is irrelevant to record the failure item first and not to fix it manually in this task.

### 0.3 New design document

Create:

```text
docs/plan/trajectory/embedded-search-provider-visible.md
```

The document contains:

- I'm sorry, I'm sorry.
  - embedded search gate.
  - Bash Initial injection `find` / `grep`.
  - main/Explore/Bash Prompt's embedded branch.
  - Glob/Grep Short description branch in relation to Gate.
- PixCode The strategy for achieving this is:
  - provider-visible branch capability.
  - provider-visible branch.
  - Bash prelude.
  - embedded search backend.
- Achieving trade-offs:
  - First version of the backend `internal-cli`, not directly achieved `ARGV0=bfs/ugrep` Self-distribution.
  - Retention `argv0-dispatch` Backend, you can switch to single binary self-distribution.
  - Gate Uniform considered enabled, not done provider/source Decision.
  - Branch Capability receives model information, one issue of which is a global feature flag short circuit.

Authentication:

```bash
test -f docs/plan/trajectory/embedded-search-provider-visible.md
```

## Case 1: extracted from

The following Chase 1-5 is the default achievement step for embedded brancy; CMD / Legacy shell fallback will return direct Glob/Grep Branch.

### 1.1 Preparation of failed tests

Add:

```text
apps/pixcode-cli/packages/core/tests/runtime-embedded-search-capability.test.ts
```

Test coverage:

- Capability input must be accepted `ModelRef`.
- Default Do Not Pass `embeddedSearchBranchEnabled` + Bash available to enable embedded search.
- Visible `embeddedSearchBranchEnabled: true` + Bash unviilable embedded since.
- The global flag is short-circuited when closed.
- dcision context maintains secure model information, morphological reference MCS:
  - `context.modelRef`
  - `context.modelId`
  - `context.providerId`
  - `context.providerKind`
  - `context.baseURL`
- Unpress Moder id/provider/source judge the switch, but the test is to prove that the model information has been entered.

Test command:

```bash
pnpm --filter @pixcode/core test -- runtime-embedded-search-capability.test.ts
```

Expectations:

- Test failed first, prompt module does not exist or function does not exist.

### 1.2 Achievement of a lanch capability helper

Add:

```text
apps/pixcode-cli/packages/core/src/embedded-search/capability.ts
```

Export:

```ts
import type { ModelConnectionInfo, ModelConnectionPort, ModelRef } from "@pixcode/contracts";

const ENABLE_EMBEDDED_SEARCH_BRANCH = true;

type SanitizedModelConnectionInfo = Omit<ModelConnectionInfo, "apiKey" | "headers">;

export interface EmbeddedSearchBranchCapabilityContext {
  bashAvailable: boolean;
  connection?: ModelConnectionInfo;
  embeddedSearchBranchEnabled?: boolean;
  modelRef: ModelRef;
}

export interface ResolvedEmbeddedSearchBranchCapabilityContext {
  baseURL?: string;
  connection?: SanitizedModelConnectionInfo;
  modelId: string;
  modelRef: ModelRef;
  providerId?: string;
  providerKind?: ModelConnectionInfo["providerKind"];
}

export type EmbeddedSearchBranchCapabilityReason =
  | "supported"
  | "disabled_by_global_flag"
  | "bash_unavailable";

export interface EmbeddedSearchBranchCapabilityDecision {
  context: ResolvedEmbeddedSearchBranchCapabilityContext;
  reason: EmbeddedSearchBranchCapabilityReason;
  useEmbeddedSearchBranch: boolean;
}

export function evaluateEmbeddedSearchBranchCapability(
  context: EmbeddedSearchBranchCapabilityContext,
): EmbeddedSearchBranchCapabilityDecision {
  const resolvedContext = resolveCapabilityContext(context);
  const branchEnabled = context.embeddedSearchBranchEnabled ?? ENABLE_EMBEDDED_SEARCH_BRANCH;

  if (!branchEnabled) {
    return {
      context: resolvedContext,
      reason: "disabled_by_global_flag",
      useEmbeddedSearchBranch: false,
    };
  }

  if (!context.bashAvailable) {
    return {
      context: resolvedContext,
      reason: "bash_unavailable",
      useEmbeddedSearchBranch: false,
    };
  }

  return {
    context: resolvedContext,
    reason: "supported",
    useEmbeddedSearchBranch: true,
  };
}

export function resolveEmbeddedSearchBranchCapability(input: {
  bashAvailable: boolean;
  embeddedSearchBranchEnabled?: boolean;
  modelConnectionPort?: ModelConnectionPort;
  modelRef: ModelRef;
}): EmbeddedSearchBranchCapabilityDecision {
  let connection: ModelConnectionInfo | undefined;
  try {
    connection = input.modelConnectionPort?.resolveConnection(input.modelRef);
  } catch {
    connection = undefined;
  }

  return evaluateEmbeddedSearchBranchCapability({
    bashAvailable: input.bashAvailable,
    connection,
    embeddedSearchBranchEnabled: input.embeddedSearchBranchEnabled,
    modelRef: input.modelRef,
  });
}

function resolveCapabilityContext(
  context: EmbeddedSearchBranchCapabilityContext,
): ResolvedEmbeddedSearchBranchCapabilityContext {
  return {
    baseURL: context.connection?.baseURL,
    connection: context.connection ? sanitizeModelConnectionInfo(context.connection) : undefined,
    modelId: context.connection?.model?.modelId ?? context.modelRef.modelId,
    modelRef: context.modelRef,
    providerId: context.connection?.providerId,
    providerKind: context.connection?.providerKind,
  };
}

function sanitizeModelConnectionInfo(
  connection: ModelConnectionInfo,
): SanitizedModelConnectionInfo {
  const { apiKey: _apiKey, headers: _headers, ...safeConnection } = connection;
  return safeConnection;
}
```

Only allow the extension of subsequent model branches `evaluateEmbeddedSearchBranchCapability` Add new judgements, such as:

```ts
if (isEmbeddedSearchCapableModel(resolvedContext.modelId)) {
  return {
    context: resolvedContext,
    reason: "supported",
    useEmbeddedSearchBranch: true,
  };
}
```

Note:

- Helper Received `modelRef`, not press the model switch now, and the following can complement the model branch.
- `resolveEmbeddedSearchBranchCapability` Form and MCS Unanimously: Call point inbound `modelConnectionPort` and `modelRef` Helper's internal security. resolve/sanitize connection.
- Global flag is a one-time short-circuit entrance, which is read by default while running `ENABLE_EMBEDDED_SEARCH_BRANCH`; Tests and bench can be passed `embeddedSearchBranchEnabled` Visible coverage.
- The Global Flag judgement cannot be repeated in any prompt builder or tool review.
- Unity within the target branch is considered enabled and cannot be pressed provider/source/variant Guess.
- The default model's short prompt/tool Wording is still controlled by the existing model prompt branch and cannot be mixed with embedded search brancy capability.
- Helper must be a pure function that is easy to test and provider-visible Construct to reuse.

### 1.3 Run test

Implementation:

```bash
pnpm --filter @pixcode/core test -- runtime-embedded-search-capability.test.ts
```

Expectations:

- brancy capability test passed.

## Phase 2: Adjustment provider-visible Prompt and tool exposure

### 2.1 Modifications built-in login login

Documents:

```text
apps/pixcode-cli/packages/core/src/tool/handlers/index.ts
```

Objectives:

- Embedded brancy: not registered direct `Glob` / `Grep` provider tools.
- Direct Blanch: Continue registration `Glob` / `Grep`.
- Deletes the current ad hoc exclude logic and replaces it with a visible parameter.
- Both Main anent and Explore subagent are required to re-use the same lanch capacity decision to avoid one hidden and another still exposed.

Interface form:

```ts
export interface RegisterBuiltInToolsOptions {
  embeddedSearchEnabled?: boolean;
}

export function registerBuiltInTools(
  registry: ToolRegistry,
  dependencies: BuiltInToolDependencies,
  options: RegisterBuiltInToolsOptions = {},
): void {
  const exposeDirectSearchTools = !options.embeddedSearchEnabled;

  if (exposeDirectSearchTools) {
    registry.register(globToolEntry(dependencies));
    registry.register(grepToolEntry(dependencies));
  }
}
```

Receiving and Inspection Point:

- Do not control behavior by "note out exclude logic".
- Registered acts only by `embeddedSearchEnabled` Decision.
- Default end of embedded Branch `tools[]` \_Other Organiser `Glob` / `Grep`.

### 2.2 Modify the Bash branch

Documents:

```text
apps/pixcode-cli/packages/core/src/tool/handlers/bash-prompt.ts
```

Objectives:

- EMbedded lanch exact contract: avoid list not included `find` / `grep`, only keep `cat`, `head`, `tail`, `sed`, `awk`, or `echo`.
- Direct lanch preserves the current "avoiding Bash Run" find/grep/cat/head/tail/sed/awk/echo"I'm sorry, I'm sorry. PixCode Rules.

Suggested interface:

```ts
export interface BuildBashPromptOptions {
  embeddedSearchEnabled?: boolean;
}

export function buildBashPrompt(options: BuildBashPromptOptions = {}): string {
  const avoidTools = options.embeddedSearchEnabled
    ? "`cat`, `head`, `tail`, `sed`, `awk`, or `echo`"
    : "`find`, `grep`, `cat`, `head`, `tail`, `sed`, `awk`, or `echo`";

  return `... ${avoidTools} ...`;
}
```

Receiving and Inspection Point:

- Default embedded Branch, Bash programt no longer advises models to avoid `find` / `grep`.
- Default embedded brancy, avoid list exact contains `cat`, `head`, `tail`, `sed`, `awk`, or `echo`.
- Direct lanch is unaffected.

### 2.3 Modifications Agent tool description

Documents:

```text
apps/pixcode-cli/packages/core/src/tool/handlers/agent.ts
```

Objectives:

- embedded branch: Agent/Task Description does not claim subagent possession `Glob` / `Grep` direct tools.
- Direct Blanch: Continue listing `Glob` / `Grep`.
- Explore non-scription of embedded lanch `(Tools: Glob, Grep, Read, Bash, WebFetch, WebSearch, TodoWrite)` This type of direct leaks.

Receiving and Inspection Point:

- Default embedded brancy provider-visible Tool schema, no. Glob/Grep direct tools.
- Agent Tool description does not appear either."Tools: Glob, Grep".

### 2.4 Modifications to Explore subagent program and allowed tools

Documents:

```text
apps/pixcode-cli/packages/core/src/subagent/explore.ts
```

Objectives:

- embedded branch:
  - ♪ Allowed ols ♪ `Glob` / `Grep`.
  - use the program example `Use \`find\` via Bash for broad file pattern matching`.
  - use the program example `Use \`grep\` via Bash for searching file contents with regex`.
  - Bash read-only List allowed `find` and `grep`.
- direct branch:
  - Include `Glob` / `Grep`.
  - propt use direct `Glob` / `Grep` expression.

Suggested interface:

```ts
export interface BuildExploreSubagentOptions {
  embeddedSearchEnabled?: boolean;
}

export function buildExploreAllowedTools(options: BuildExploreSubagentOptions = {}): string[] {
  const baseTools = ["Bash", "Read", "WebFetch", "WebSearch", "TodoWrite"];

  if (options.embeddedSearchEnabled) {
    return baseTools;
  }

  return ["Bash", "Glob", "Grep", "Read", "WebFetch", "WebSearch", "TodoWrite"];
}
```

Receiving and Inspection Point:

- Explore's Glob/Grep Whether or not to appear is entirely up to the branch.
- Explanatory note in document Glob/Grep Direct exposure non-embedded Branch behavior.
- From Explore, Bashir. read-only Command list contains embedded brancy `find, grep`.

### 2.5 plan mode program

Documents:

```text
apps/pixcode-cli/packages/core/src/tool/handlers/plan-mode-prompts.ts
```

Objectives:

- EMBEEDED BRANCH: Jean Plan Use prompt `find`, `grep`, and Read Find patterns/conventions.
- Direct Blanch: Continue `${GLOB_TOOL_NAME}` / `${GREP_TOOL_NAME}`.

Receiving and Inspection Point:

- Default embedded brancy provider-visible No direct Glob/Grep guidance.

### 2.6 Changes dedicated-tool List

Documents:

```text
apps/pixcode-cli/packages/core/src/context/dynamic-sections.ts
```

Objectives:

- I'm sorry, Embedded Blanche. `# Using your tools` dedicated-tool \_Other Organiser Glob/Grep.
- Direct brancy to show up. Glob/Grep dedicated-tool guidance.
- The section also completes the helper level branch and test if the current command program is not enabled and avoids future drift opening.

Receiving and Inspection Point:

- Default Ebeded Blanchmain system education does not appear again 'use Glob/Grep Direct signs'.
- The existing direct Blanch dedicated-tool guidance is not deleted by mistake.

### 2.7 Modify Session review fallback

Documents:

```text
apps/pixcode-cli/packages/core/src/context/dynamic-sections.ts
```

Objectives:

- If the current session guidance still constructs the route evaluation fallback, the following string is used:
  - `find` or `grep` via the Bash tool
- Direct Blanch example:
  - the Glob or Grep

Receiving and Inspection Point:

- Not again. `Glob or Grep` Less `the` or `via Bash` Less `the Bash tool` The drift.
- If this section is disabled in the command program, the test retains the helper level overwrite to avoid subsequent starts.

### 2.8 Updates provider-visible Test

Amendments:

```text
apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts
apps/pixcode-cli/packages/core/tests/context-builder.test.ts
```

New assertion:

- Default embedded Blanch:
  - `tools[].name` \_Other Organiser `Glob` / `Grep`.
  - Bash Prompt does not contain "avoid" find/grep".
  - Avoid list example contains `cat`, `head`, `tail`, `sed`, `awk`, or `echo`, do not contain `find` / `grep`.
  - main `# Using your tools` dedicated-tool \_Other Organiser Glob/Grep.
  - Main session fallback contains `find` or `grep` via the Bash tool.
  - Explore education example `Use \`find\` via Bash for broad file pattern matching`.
  - Explore education example `Use \`grep\` via Bash for searching file contents with regex`.
  - Explore Bash read-only List contains `find, grep`.
  - Plan prompt contains `find`, `grep`, and Read.
  - Agent Cannot initialise Evolution's mail component. `Tools: Glob, Grep`.
- direct branch:
  - `tools[].name` Organisation `Glob` / `Grep`.
  - Glob/Grep Short determination continues to meet the baseline of direct contract.

Implementation:

```bash
pnpm --filter @pixcode/core test -- tool-contracts.test.ts context-builder.test.ts
```

Expectations:

- provider-visible Test passed.

## Phase 3: Add internal-cli embedded search backend

### 3.1 Prepared internal-cli Backend Test

Add:

```text
apps/pixcode-cli/packages/cli/tests/internal-search.test.ts
```

Test coverage:

- `grep pattern file` Output Real `grep` Match line.
- `grep -e pattern file` It's true. `grep` Parameters cannot be used PixCode him refused.
- `grep -Rni --include "*.ts" --exclude-dir ignored pattern .` Pass it through to the real world. `grep`.
- `cat file | grep pattern` This type of stdin pipe input must be kept.
- `find . -name "*.ts"` Output Real `find` Matches the file.
- `find . -type f -name "*.ts" -print` It's true. `find` No, predicate, you can't. PixCode him refused.
- Invalid predicate / flag's stderr and exit code from real commands, not PixCode Privately unsupported.

Implementation:

```bash
pnpm --filter @pixcode/cli test -- internal-search.test.ts
```

Expectations:

- Test failed first, the prompt module does not exist or the command is not accessed.

### 3.2 Definition

Add or place shared type files:

```ts
export type EmbeddedSearchBackendKind = "internal-cli" | "argv0-dispatch";

export interface EmbeddedSearchBackend {
  kind: EmbeddedSearchBackendKind;
  command: string;
  args?: string[];
}
```

Binding:

- `internal-cli` It's the first version of the actual back.
- `argv0-dispatch` This is the future single binary self-distribution backend. The first version only requires prelude builder to generate strings, and does not require runtime sub-commands to be fully available.
- Bash Handler, ExchangeReQuest, daapter testes `EmbeddedSearchBackend` We can't just fall apart. `__internal-search` String.

### 3.3 Realization

Add:

```text
apps/pixcode-cli/packages/cli/src/internal-search/embedded-search-cli.ts
```

Export:

```ts
export type EmbeddedSearchCommand = "grep" | "find";

export interface EmbeddedSearchIo {
  cwd: string;
  stdin?: NodeJS.ReadableStream;
  stdout: { write(chunk: string | Uint8Array): void };
  stderr: { write(chunk: string | Uint8Array): void };
}

export async function runEmbeddedSearchCli(argv: string[], io: EmbeddedSearchIo): Promise<number>;
```

Realization strategy:

- First edition international backend not handwritten `find` / `grep` Parameter sub-resolution; Models generate real command parameters, and sub-assembly is responsible for degradation of performance.
- `__internal-search grep ...` Pass. `spawn("grep", argv)` From the host's real. `grep`.
- `__internal-search find ...` Pass. `spawn("find", argv)` From the host's real. `find`.
- Stdin, stdout, stderr, cwd, exit code must be kept in the semantic of the true command.
- All parameters supported by a genuine order must be passed through; PixCode him, check only the first sub-command. `find` or `grep`.
- If follow-up provides consistent capability across the platform, switch back to booklid `bfs` / `ugrep` or `argv0-dispatch`, cannot return to the handwritten parameter subset.

Note:

- It's not. provider-visible Differences; The model still only sees Bashir. `find` / `grep`.
- With bundled `bfs` / `ugrep` The differences of the backend are recorded in the docs.

### 3.5 Access CLI dispatch

Amendments:

```text
apps/pixcode-cli/packages/cli/src/run.ts
```

Objectives:

- Support internal commands:

```bash
pixcode __internal-search grep ...
pixcode __internal-search find ...
```

Receiving and Inspection Point:

- Normal CLI Use the path unchanged.
- International company does not initiate full interactive sessions.
- International command does not output welcome, version banner, debug text.
- The command only acts as `EmbeddedSearchBackend.kind === "internal-cli"` The backend realizes the details.

Implementation:

```bash
pnpm --filter @pixcode/cli test -- internal-search.test.ts
```

Expectations:

- internal-cli Backend test passed.

## Chase 4: Keep Bashir find/grep Prelude Support Code (not currently injected)

### 4.1 Extension

Amendments:

```text
apps/pixcode-cli/packages/contracts/src/interfaces/execution.port.ts
```

Add:

```ts
export type EmbeddedSearchBackendKind = "internal-cli" | "argv0-dispatch";

export interface EmbeddedSearchBackend {
  kind: EmbeddedSearchBackendKind;
  command: string;
  args?: string[];
}

export interface ExecutionEmbeddedSearchPrelude {
  kind: "embedded-search";
  backend: EmbeddedSearchBackend;
}
```

Yes. `ExecutionRequest` Add:

```ts
bashPrelude?: ExecutionEmbeddedSearchPrelude;
```

Binding:

- Allow only adapter in `command.mode === "shell"` and `shellProfile === "posix-bash"` is used.
- Yeah. `execFile`, non-Bash shell, non-shell Mode is null and void.

### 4.2 Preparation of prelude tests

Add:

```text
apps/pixcode-cli/packages/adapters/tests/embedded-search-prelude.test.ts
```

Test coverage:

- Output Organisation `unalias find` / `unalias grep`.
- Output Organisation `find()` shell function.
- Output Organisation `grep()` shell function.
- I don't know what you're talking about.
- `internal-cli` Backend Generation `command <backend> find "$@"` / `command <backend> grep "$@"`.
- `argv0-dispatch` Backend Generation `ARGV0=bfs` / `ARGV0=ugrep` The form of shell play.
- The user command is spelled after prelude.
- Nothing. `bashPrelude` Do not change the command.

Implementation:

```bash
pnpm --filter @pixcode/adapters test -- embedded-search-prelude.test.ts
```

Expectations:

- Test failed first, prompt module does not exist.

### 4.3 Realization of prelude helper

Add:

```text
apps/pixcode-cli/packages/adapters/src/exec/embedded-search-prelude.ts
```

Export:

```ts
import type { ExecutionEmbeddedSearchPrelude } from "@pixcode/contracts";

export function applyEmbeddedSearchPrelude(
  command: string,
  prelude?: ExecutionEmbeddedSearchPrelude,
): string {
  if (!prelude || prelude.kind !== "embedded-search") {
    return command;
  }

  const findFunction = buildEmbeddedSearchFunction("find", prelude.backend);
  const grepFunction = buildEmbeddedSearchFunction("grep", prelude.backend);

  return [
    "unalias find 2>/dev/null || true",
    "unalias grep 2>/dev/null || true",
    findFunction,
    grepFunction,
    command,
  ].join("\n");
}
```

`internal-cli` Backend generation:

```bash
find() { command pixcode __internal-search find "$@"; }
grep() { command pixcode __internal-search grep "$@"; }
```

`argv0-dispatch` Backend set-up generation:

```bash
find() { ARGV0=bfs command pixcode -S dfs -regextype findutils-default "$@"; }
grep() { ARGV0=ugrep command pixcode -G --ignore-files --hidden -I "$@"; }
```

Note:

- ShellQuote helper can reuse the existing intra-adapter quate function; If not, add private `shellQuote` and complete test single quote transposition.
- `internal-cli` Use `command <quoted backend invocation>` It's to avoid a shell funcing.
- `argv0-dispatch` The first edition is reserved only as a backend extension; Not enabled in runtime config if no actual runtime support is available.
- The helper is not responsible for judgement of lanch capability, but only for string transformation.

### 4.4 Access to NodeExchangeAdapter (requests for prelude only supported)

Amendments:

```text
apps/pixcode-cli/packages/adapters/src/exec/index.ts
apps/pixcode-cli/packages/adapters/src/exec/cwd-capture.ts
```

Access order:

1. Only caller visible entry `ExecutionRequest.bashPrelude` and `shellProfile === "posix-bash"` , Generate prelude-wrapped command.
2. And then you're gonna do the cwd capture rapping.
3. Give it to me. `resolveExecutionCommand`.

Reason:

- cwd capture must capture the final cwd after the user command is executed.
- Prelude is the shell initialization that should take effect before the user command.

Update test:

```text
apps/pixcode-cli/packages/adapters/tests/exec.test.ts
```

Add case:

- shell command `grep foo file.txt` Only `bashPrelude` The actual command at the time of existence contains a funcing injection.
- cwd capture and prelude are still active when cwd capture marker is after the user command.

Implementation:

```bash
pnpm --filter @pixcode/adapters test -- embedded-search-prelude.test.ts exec.test.ts
```

Expectations:

- The adapter test passed.

## Case 5: Pass the lanch capability through runtime and Bashir

### 5.1 Added embedded search backend

Amendments:

```text
apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts
apps/pixcode-cli/packages/core/src/tool/executor/types.ts
```

Objectives:

- Runtime config carries:

```ts
embeddedSearchBackend?: {
  kind: "internal-cli" | "argv0-dispatch";
  command: string;
  args?: string[];
};
```

CLI Fill in:

```ts
{
  kind: "internal-cli",
  command: process.execPath,
  args: [resolvedCliEntryPath, "__internal-search"],
}
```

SEA/packaged Site fill:

```ts
{
  kind: "internal-cli",
  command: process.execPath,
  args: ["__internal-search"],
}
```

Realization of requirements:

- dev Node mode and packaged binary mode have been passed CLI Bootstrap information judgement.
- Not in the core, guess. `process.argv`.
- If you cannot construct backend, Branch Capability, even if it is available, does not inject runtime prelude and records the cause of debug grade.
- The first edition is actually imported. `internal-cli`;`argv0-dispatch` Stable interface for subsequent replacement only.
- `createToolExecutor(...)` Adds deps `embeddedSearchBackend`, by runtime config.

### 5.2 ToolExactionContext fax

Amendments:

```text
apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts
apps/pixcode-cli/packages/core/src/tool/types.ts
```

Objectives:

- Calculate on each tool call:

```ts
const embeddedSearchDecision = resolveEmbeddedSearchBranchCapability({
  bashAvailable: registry.has("Bash"),
  modelConnectionPort: deps.modelConnectionPort,
  modelRef,
});
```

- Import `ToolExecutionContext`:

```ts
embeddedSearch: {
  enabled: embeddedSearchDecision.useEmbeddedSearchBranch,
  backend: deps.embeddedSearchBackend,
}
```

Receiving and Inspection Point:

- provider-visible Constructs and runstime executes using the same branch capability helper.
- provider-visible Blanche capability does not depend on back kind.
- Do not repeat model judgements in each prompt builder.

### 5.3 Bash Handler not set bashPrelude

Amendments:

```text
apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts
```

Objectives:

- provider-visible The embedded lanch is still open, but Bash Handler does not construct:

```ts
bashPrelude: {
  kind: "embedded-search",
  backend: context.embeddedSearch.backend,
}
```

- `context.embeddedSearch.enabled === true` And when the backend exists, let's not put it. `bashPrelude` To the adapter.
- Directly executed by local shell `find` / `grep`; CMD or, if the command is missing, give the Bash the wrong feedback to the model to adapt itself.
- Prelude type, daapter helper and backend codes are maintained, and follow-up can be restored by switch.

Add a new Chinese comment:

```ts
// Temporary strategy: provider-visible embedded branch remains open, but the execution layer is not injected first
// find()/grep() function, directly relies on the find/grep of the user's local shell.
```

Update test:

```text
apps/pixcode-cli/packages/core/tests/bash-handler.test.ts
```

Add case:

- - back present: ExactReQuest `bashPrelude`.
- EscapeReQuest `bashPrelude`, don't throw it wrong.
- EscapeReQuest does not contain `bashPrelude`.

Implementation:

```bash
pnpm --filter @pixcode/core test -- bash-handler.test.ts
```

Expectations:

- Bash Handler test passed.

### 5.4 Registered in tools using lanch capacity

Amendments:

```text
apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts
```

Objectives:

- Runtime when initializing registry:

```ts
const builtInToolAllowlist = resolveBuiltInToolAllowlist(this.config);
const bashAvailableForBuiltIns =
  builtInToolAllowlist === undefined || builtInToolAllowlist.includes("Bash");

const embeddedSearchDecision = resolveEmbeddedSearchBranchCapability({
  bashAvailable: bashAvailableForBuiltIns,
  modelConnectionPort: this.modelConnectionPort,
  modelRef: this.defaultModelRef,
});

registerBuiltInTools(registry, dependencies, {
  embeddedSearchEnabled: embeddedSearchDecision.useEmbeddedSearchBranch,
});
```

Receiving and Inspection Point:

- No, I'm not. built-ins Call before registration `registry.has("Bash")` Bash avilbility.
- Default embedded lanch unexposed direct Glob/Grep tools.
- Keep the current direct when the global tag disabled or Bashir is capable Glob/Grep Behavior.

## Phase 6: End-to-end authentication

### 6.1 Provider-visible snapshot authentication

Add or update tests:

```text
apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts
```

It is asserted that:

- model `claude-opus-4-8-cc`:
  - \_Other Organiser `Glob` / `Grep`.
  - Bash determination does not discourage `find` / `grep`.
  - Quite a bit. `cat`, `head`, `tail`, `sed`, `awk`, or `echo`, do not contain `find` / `grep`.
  - main system dedicated-tool guidance does not contain Glob/Grep.
  - Yes, session fallback `find` or `grep` via the Bash tool.
  - Agent no leaking `Tools: Glob, Grep`.
  - Explore program exact with Bash `find` / `grep` Two rows.
  - Explore allowed tools `Glob` / `Grep`.
  - Plan Use prompt `find`, `grep`, and Read.
- global flag disabled:
  - direct Glob/Grep It's still possible.
  - Glob/Grep description/schema . The direct lanch test maintains the current limit.
- Bash unavailable:
  - direct Glob/Grep It's still possible.
  - provider-visible I don't think I'm gonna get in there.

Implementation:

```bash
pnpm --filter @pixcode/core test -- tool-contracts.test.ts context-builder.test.ts
```

Expectations:

- provider-visible tests through.

### 6.2 Runtime smoke authentication

Add test position priority:

1. `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`
2. If you need to be complete CLI Shim, put it on. `apps/pixcode-cli/packages/cli/tests/internal-search.test.ts`

Construct a temporary directory:

```text
tmp/
  src/a.ts       // contains "needle"
  src/b.ts       // no match
  README.md      // contains "needle"
```

Validation command:

```bash
grep -n needle src/a.ts
find . -name "*.ts"
```

Expectations:

- `grep` Returns the output of the international shim.
- `find` Returns the output of the international shim.
- And I'm not sure if I'm gonna be able to do this, except code and grep/find Common semantics:
  - match:0
  - no match:1
  - unsupported/usage error:2

### 6.3 Complete test commands

Implementation:

```bash
pnpm --filter @pixcode/core test -- runtime-embedded-search-capability.test.ts tool-contracts.test.ts context-builder.test.ts bash-handler.test.ts
pnpm --filter @pixcode/adapters test -- embedded-search-prelude.test.ts exec.test.ts
pnpm --filter @pixcode/cli test -- internal-search.test.ts
pnpm --filter @pixcode/core typecheck
pnpm --filter @pixcode/core lint
pnpm --filter @pixcode/adapters typecheck
pnpm --filter @pixcode/adapters lint
pnpm --filter @pixcode/cli typecheck
pnpm --filter @pixcode/cli lint
```

Expectations:

- All orders passed.
- If... CLI Package No Independence `typecheck` / `lint` Script, record. package.json Actual situation and enforcement of the root-level alternative orders:

```bash
pnpm typecheck
pnpm lint
```

## Chase 7: End and Submission

### 7.1 Review diff

Implementation:

```bash
git diff -- docs/plan/trajectory/embedded-search-provider-visible.md apps/pixcode-cli/packages/core apps/pixcode-cli/packages/adapters apps/pixcode-cli/packages/cli apps/pixcode-cli/packages/contracts
```

Checklist:

- provider-visible Wording is the same as the Branch target.
- Blanche Capability Helper does not repeat judgement.
- Glob/Grep Direct tools are not deleted, just press lanch to be exposed.
- Bash prelude is not currently injected by Bash Handler; I'm just getting it in the open, adapter. `bashPrelude` The impact of the time.
- CLI Internal search does not output extra banner.
- Test Overwrite Exact Wording, Tool Exposure, Runtime no-prelude Strategy.
- Docs records the first edition of the trade-off.

### 7.2 Not for this round Stage / Committee

Users have added: do not autocommit, do not push, do not stage after completion. Only unstaged workspace changes are retained for practical implementation for user review.

### 7.3 Final inspection unstaged diff

Implementation:

```bash
git diff --stat
git diff
```

Confirm:

- No, no, no. provider-visible List dump file included in submission.
- Can not get folder:%s:%s
- No changes to UI or remote control file.

### 7.4 Committee Draft (not implemented in current cycle)

If the user expressly requests submission after the review, the submission statement may be used:

```text
Switches PixCode's default provider-visible surface to the embedded search branch.

Keeps CMD and legacy shell fallback on the direct Glob/Grep branch, while Bash find/grep are routed through an embedded search backend for supported POSIX shells.

Verification:
- pnpm --filter @pixcode/core test -- runtime-embedded-search-capability.test.ts tool-contracts.test.ts context-builder.test.ts bash-handler.test.ts
- pnpm --filter @pixcode/adapters test -- embedded-search-prelude.test.ts exec.test.ts
- pnpm --filter @pixcode/cli test -- internal-search.test.ts
- pnpm --filter @pixcode/core typecheck
- pnpm --filter @pixcode/core lint
- pnpm --filter @pixcode/adapters typecheck
- pnpm --filter @pixcode/adapters lint
- pnpm --filter @pixcode/cli typecheck
- pnpm --filter @pixcode/cli lint
```

## Rollback Programme

If bench or runtime smoke found degradation caused by embedded search brancy:

1. Will `ENABLE_EMBEDDED_SEARCH_BRANCH` Temporary as `false`, keep the code but close the default entry.
2. If you need to roll back completely:

```bash
git revert <commit-sha>
```

3. Re-execut after rollback:

```bash
pnpm --filter @pixcode/core test -- tool-contracts.test.ts context-builder.test.ts bash-handler.test.ts
pnpm --filter @pixcode/adapters test -- exec.test.ts
```

## Acceptance and inspection standards

- Default provider-visible request not to expose Glob/Grep tools.
- Default Bash Prompt does not persuade models to avoid running with Bash `find` / `grep`.
- Default Plan prompt and Agent Discription go Bash `find` / `grep` wording.
- CMD / legacy shell fallback provider-visible Exposure direct Glob/Grep tools.
- Bash runtime called through the subjected operation in default embedded brancy PixCode embedded search backend.
- direct Glob/Grep fallback lanch Keep and pass the existing description/schema Test.
- All new brancy judgements are focused `embedded-search-capability.ts` There's no one left. provider/source Judgement.
- `internal-cli` It's just the first edition of the book, the future of which can be switched to `argv0-dispatch`.
- Document records the targeted behaviour and the trade-off of the first edition.
- All of them are passed.
