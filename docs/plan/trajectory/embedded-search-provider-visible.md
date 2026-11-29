# Embedded Search Branch

## Objective

PixCode Defaultly enabled embedded search brancy: provider-visible Default hidden direct Glob/GrepAnd guide Bash in prompt `find` / `grep`; Runtime takes over through Bash prelude `find` / `grep`.

Windows CMD & Legacy shell fallback not enabled embedded brancy, return direct Glob/GrepAvoid provider-visible The file claims to exist but cannot be injected while running.

## Branch, target behavior.

- Embedded opened gate and Bashir entered when available.
- Bash Injected at Initialization `find` / `grep` funaction, executed by embedded search backend (bundled pattern) `bfs` / `ugrep`).
- Shell snapshot check `rg` Availability: Only `unalias rg` I can't find the system. `rg` ♪ I'll just add embedded ♪ `rg` funct or alias.`rg` It's missing. It's not. `find` / `grep` Same mandatory shadow.
- `grep` Faction Default Passed `ugrep` Add `-G --ignore-files --hidden -I`and excludes `.git/.svn/.hg/.bzr/.jj/.sl`; Yes, I did. `-*-filter*`,`-*-pager*`,`-*-view*`,`-*-format-open*`,`-*-config*`,`---*`,`-@*`,`-*-save-config*` Clockback System `grep "$@"`.
- Shell compliance check internal binary execution, downgraded to system when not available `find` / `grep "$@"`.
- Windows is only down to Git Bash/MSYS/Cygwin This one. POSIX Shell was injected into it. Yes, I did. `msys` / `cygwin` / `win32` Use of time `ARGV0=... "<binary>"` Form Call to Avoid Dependency `exec -a`.
- Windows shell snapshot converts internal binary, snapshot, cwd capture files into Git Bash-recognised host path `/c/...` or `//server/...` Format, and filter Git Bash automatically `winpty` aliases.
- I'm sorry, Embedded Blanch. provider-visible `tools[]` Direct `Glob` / `Grep`.
-       `find` / `grep`, exact remaining item is ``cat``, ``head``, ``tail``, ``sed``, ``awk``, or ``echo``.
- Explore program used by:
  - `Use \`find\` via Bash for broad file pattern matching`
  - `Use \`grep\` via Bash for searching file contents with regex`
- I'm sorry, Embedded Blanch. Plan Use prompt `find`/Glob, `grep`/Grep, and Read patterns/conventions.
- Glob/Grep Direct tool determination short/long prompt branch, selected by model; It's not the equivalent of embededed search gate.
- I'm sorry, Embedded Blanche. provider-visible (a) Evidence of contract tests; Direct lanch's short Glob/Grep Decription is verified separately.

## PixCode Realization strategy

Demolition into three layers:

- Blanche capability: Model senses `evaluateEmbeddedSearchBranchCapability` / `resolveEmbeddedSearchBranchCapability`, form reference MCS capability helper. The current default glibal flag is open, followed by a model or runtime date in the same function.
- Bash prelude builder: generated from back `find()` / `grep()` shell play and missing in user environment `rg` Time additions `rg()` function.
- Used in version one. `internal-cli` Transparently forward to host environment for real `find` / `grep`, you can switch to the future `argv0-dispatch`(single binary press) `ARGV0` Distribution `bfs` / `ugrep`).

## Current realization of borders

- Capability helper at `apps/pixcode-cli/packages/core/src/embedded-search/capability.ts`, to share runtime and tool extracutor to avoid tool layer inverse dependence on runtime helpers.
- Bootstream Default Injection `internal-cli` backend; Available `PIXCODE_EMBEDDED_SEARCH_COMMAND` Override one issue.
- `internal-cli` Do Not Handwritten `find` / `grep` Parameter sub-resolution; It defaults to pass through argv, stdin, stdout, stderr and exit code to avoid being used when models generate real parameters PixCode him refused.
- `internal-cli rg` Reuse `ripgrep` WASM Reliance on execution for real `rg` Parameters, not available for shell only `rg` by prelude; It's not. `grep` It's not gonna change. `Grep` Tool's. provider-visible contract.
- `grep` Shell funcing will go back to the system with the above bypass list first `grep "$@"`;`internal-cli grep` Keeps the same set of bypass to ensure that the default parameters are not confused when calling directly back.
- `internal-cli` It's... `grep` Default noise control for embedded lanch achieved at low cost: non-special parameter scene preset `-G -I --exclude-dir=.git --exclude-dir=.svn --exclude-dir=.hg --exclude-dir=.bzr --exclude-dir=.jj --exclude-dir=.sl`.
- provider-visible I'm sorry to hear that, but I didn't want to hear it. Even if shell itself is... CMD, main and Explore still hide direct Glob/Grep.
- Runtime Bash prelude in default pair POSIX Shell action and Windows Git Bash open; CMD / Legacy shell fallback POSIX function.
- Git Bash prelude path conversion will be used when Git Bash prelude is injected, ensuring that the absolute path parameters for backcommand and Windows are converted to the Git Bash path.
- Default main and Excelle runtime provider-visible You know, tools unexposed under embedded brancy. Glob/Grep; Only when embedded lanch is closed or Bash is not available do you return to direct Glob/Grep.
- Bash request only `embeddedSearch.enabled === true`, backend exists and session shell selection supports runtime prelude only `bashPrelude`.
- Bash prelude. `internal-cli` Backend will first check the execution of the backcommand; If not available, lower level to system `find` / `grep "$@"`.
- `argv0-dispatch` Saved in prelude contract with complete `ugrep -G --ignore-files --hidden -I --exclude-dir=...` Default parameters; Current default is still `internal-cli`.

## Provider-visible Tool control border

For the current round provider-visible Tool contract test is a baseline rather than a locally exported request record; Export provider-visible Sixture only serves as evidence of return. The tool in the sorted sub-area by `name.localeCompare(...)` Sort and skip direct in the list of candidates for embedded search `Glob` / `Grep`.

This round is adjusted only PixCode Supported provider-visible Surface:

- `AskUserQuestion`: Update provider-visible input schema.
- `Bash`: using short editions of embeddedsearch brancy; Avoid list does not contain `find` / `grep`, timeout file with default `120000` and max `600000`. Run-timeout default value is not in the current cycle.
- `Read`\_Other Organiser `pages` Wait. PixCode Unsupported provider-visible Parameters, updating short versions only PixCode Supported text.
- `EnterPlanMode`: Use short versions of prompt. Using the explorer tool file in EMbededded search brancy `find`/Glob,`grep`/Grep, Read.
- `ExitPlanMode`: Reservations PixCode Currently there is no plan file system, schema still requires model transmission `plan` Parameters; Use short versions of prompt structures and semantics within this boundary.
- `WebFetch`: Use short versions of prompt.
- `WebSearch`: Update provider-visible input schema.
- Tool order: Sorting partitions only contains PixCode (a) Registered tools; Tools in the sub-region (including locally agreed integration tools) by `name.localeCompare(...)` Sorts, and the remaining tools are added to the end in relative order after local registration/filtration.

`TodoRead` / `TodoWrite` Inclusion of sorted partitions as a local agreement and sorted by their own name; It doesn't show. `Task*` Sorting slots, does not mean PixCode Achieved `Task*` It's... id-based task-store Semantics.

## Achieving trade-offs

- Current Gate Undifferent provider/source/variant, harmonization is considered to be enabled.
- The first edition of Embedded Blanch is not used. `ARGV0=bfs/ugrep` Self-distributed binary, but passed `internal-cli` Backend lowers the cost of realization; Parameters are not broken. Follow the host to be real. `find` / `grep`And make up for the low cost. `grep` Default exclusion,`-I`,`-G`, special parameters bypass and prelude fallback.
- `internal-cli` It is a strategy, not a structural fact; The public border is named `EmbeddedSearchBackend`.
- CMD I'm leaving on purpose. non-embedded/direct branch. Follow-up to support PowerShell/CMD Wait, wait. POSIX Shell, it needs to be designed alone. provider-visible Wording with run-time shim cannot be reused.
- PixCode Do Not Add `Cron*`,`EnterWorktree`,`ExitWorktree`,`LSP`,`NotebookEdit`,`ScheduleWakeup`,`Task*`,`Workflow` Default capacity for registration.
- `ExitPlanMode` The plan file reading system will not be achieved for the time being, so the plant will clearly request `plan` parameter.
