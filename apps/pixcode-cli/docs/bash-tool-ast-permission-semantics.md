# Bash Tool AST Permission Semantics

## background

The Bash tool's permission, read-only, and concurrency security decisions must avoid treating dynamic shell structures as ordinary read-only commands. A typical risk is `ls $(touch out.txt)`: the model superficially calls `ls`, but the actual shell will first execute `touch` in the command substitution.

Therefore, the Bash permission link needs to identify command substitution, process substitution, sub-shell, pipeline, redirection and other nodes based on Bash AST; complex or unsafe commands return to the conservative path and are not automatically released as simple read-only commands.

## Third-party library selection

- `bash-parser` provides Bash AST, but the latest npm version is still `0.5.0`, which was released earlier and lacks maintenance activity and modern Bash coverage.
- The AST node coverage of `tree-sitter` + `tree-sitter-bash` is complete, but the Node binding is a native package; additional build/prebuild risks will be introduced in the CLI build and cross-platform installation links of the current warehouse.
- `web-tree-sitter` has appeared in the TUI indirect dependency, but it is a WASM/web binding and does not come with a Bash grammar; putting asynchronous WASM initialization into the core permission judgment will increase runtime complexity.
- `unbash` is a pure TypeScript Bash AST parser under maintenance, with 0 dependencies and synchronous API. AST can structurally distinguish command/process substitution, redirect, assignment, pipeline, and/or and compound shell nodes, so it serves as the parser basis for Bash permission semantics.

## Semantic boundaries

- Permission-related judgments first parse the AST, and then extract the safe top-level simple command argv.
- Permission matcher fallback open, read-only / concurrency-safe returns `false` when encountering command substitution, process substitution, subshell, function, loop, conditional, case, here-doc, parse error, or unknown dynamic structure.
- Simple read-only automatic allow is no longer judged only by the command name, but uses a data-driven policy: first extract the simple command argv through AST, and then verify the argv according to the command-level `safeFlags`. Read-only parameters such as `tree -a` and `tree -L 2` can be automatically allowed. Parameters such as `tree -o out.txt` that write output files are not in the safe flags and must be returned to the normal approval path.
- Display classification can still recognize top-level `cat`, `rg`, `find`, `ls > out.txt` and other read/search/list commands, but it only serves UI/summary and does not participate in security release; `sed -i*`, `find -exec/-delete` and other write semantics must override the display classification.

## Read-only policy structure

Bash read-only determination is designed based on a combination of multi-layer policy tables and executors, rather than a single allowlist:

- Main command safe flag policy: declares allowed flag and parameter types by command, covering `tree`, `sort`, `file`, `ps`, `date`, `fd`, `test` and other commands.
- Command family sub-tables are merged into the main table: git sub-commands, `rg`, `pyright`, `docker logs/inspect` and other command families maintain safe flags respectively.
- fallback allowlist and glob branches: only fallback if command structure, parameters and dynamic characteristics are safe.
- Write/execute option rejection table: Deny options like `find -delete/-exec/...` that write or execute.
- Wider permission semantics such as path targets, read-write types, redirect and git internal path are handled by separate layers.

PixCode currently implements the core subset required for Bash read-only auto-allow: AST safety checks, simple command restrictions, command-level `safeFlags`, parameter type checking, short flag combinations, `--flag=value`, `--` processing, `find` write semantic rejection. When you subsequently expand other commands, you must only change the policy table and do not add special command names to the executor.

`sed`'s expressions belong to another set of scripting languages; the original `-i` and `w` blacklists left out the execute/write forms.
The read-only judgment is changed to a complete script whitelist, and the dangerous instruction blacklist is not used. The parser only consumes existing AST argv:

- Options allowed only `-n/--quiet/--silent`, `-E/-r/--regexp-extended`, `--posix`, `-z/--zero-terminated`;
  Short options can be combined. The option must be before the script. You can use `--` to end the option before the script.
- Printing requirements quiet: The script only consists of `p`, `Np`, `N,Mp` (the address is a positive integer), connected with semicolons, and can contain input files.
- Replacement does not accept quiet, zero-separated options and file parameters: only standard input is processed, the script must match a complete
  `s/pattern/replacement/flags`, only supports `/` delimiter and `g/p/i/I/m/M` and at most one `1–9` flag.
  Escapes only support `/`, backslash, `&`, `1–9` and the common regular metacharacters `. ^ $ * + ? ( ) [ ] { } |`; other escapes are rejected.
- Control characters in scripts, semicolons in substitutions, unknown options, `-e/--expression`, `-f/--file`, `-i/--in-place`,
  Automatic release of option parameters (except for single `-` input), additional commands, and execute/write flags after the script is denied.

Returns `readOnly=false`, `concurrentSafe=false` outside the subset: Plan rejects by default, and Build requests approval.
Pipelines, command chains, wrappers and memory agents are supported to reuse the same classifier. `sed -i*` recognition of presentation layer is retained,
Privileged plain Bash can still execute the original sed command.

2026-10-28 Regression evidence: Under Linux/GNU sed, the real executor and NodeExecutionAdapter are in the temporary directory
Reproduced the old policy of allowing `e`, replacing the `e`/`w` flag of the command and creating the file without the permission request event.
After blocking and removing sed's read-only qualification for the first time, the same group of Plan calls only issued PermissionDenied, without calling the execution end or creating files;
Build can still be executed after approval, and cat/grep will continue to be released automatically. Supplementary acceptance of safe subsets in macOS/BSD sed and
Linux/GNU sed each passed 49 real execution chain scenarios: safe printing and standard input replacement direct execution, dangerous or subset
The script has zero execution and no file changes under Plan; the `-e` print of ordinary Build can still be executed after approval. Not tested on Windows.

### Compressed package viewing, Windows query and git history (2026-11-14)

The Explore sub-agent adds a batch of read-only commands commonly used under Plan to the list. The same list also determines whether Build is exempt from approval,
What Memory Agent can execute, and which sections of prefix authorization can be omitted, so each form must not write to the disk under any parameter combination.
Not connected to the Internet or executing other programs:

- `unzip`: Must bring `-l`/`-v`/`-t` one; only accept `-q`,`-C`,`-O`/`-I <character set>`.`-d`,`-o`,`-p`,`-x`,
  `-T` (change the compressed package timestamp) is rejected. Info-ZIP does not have long parameters, `--` is not the end of the parameter but a "negative" mark
  (`unzip -l -- -l a.zip` will cancel the list mode and decompress, reproduced with Info-ZIP 6.00 on 2026-11-14), so unzip, `unzip -Z`,
  Each word starting with `-` in zipinfo is fully verified by the callback according to the character whitelist: it can only be composed of letters allowed by the mode (`-O`/`-I` is followed by the character set name),
  `-`, `--` and other characters such as `:`, `^`, `$`, `/` are rejected. The reason is that the general parameter table only checks words starting with `-[A-Za-z0-9_-]` as options.
  `unzip -:-l a.zip` will be ignored as a positional parameter, and Info-ZIP will parse it into "turn on `:` and cancel `-l`" and decompress it (recurred on the same day).
  The value of `-O` can be pasted (`-Olatin1`), and the letters in the value do not count as list parameters.
  `unzip -Z` (must be the first parameter) shares the zipinfo parameter list with `zipinfo` and does not accept `-M` paging.
- `tar`: only release list mode (`-t`/`--list`), you must use `-f`/`--file` to specify the archive; support the old `tar tzf a.tgz`
  and `-tfa.tar`. Only recognizes `t v z j J f` and a few long arguments (compressed format, `--force-local`, `--wildcards`,
  `--exclude` etc.), long parameters do not accept abbreviations. GNU tar treats archive names without `/` before the colon as `host:path`
  Remote archiving will resolve the host name and call rsh; Windows drive letters `D:\x.tar`, `D:/x.tar` are also hit (Git Bash's tar
  is GNU tar), so the archive name with a colon must also be given to `--force-local`.
  Exception: `-z/-j/-J/--zstd` (and GNU tar's automatic recognition of compressed archives) calls the fixed decompressor via PATH
  (gzip, bzip2, xz, zstd), it only decompresses the stream and does not write to the disk; `-I`/`--use-compress-program` that can be specified by the command is still rejected.
- `iconv`: Do not accept `-o`/`--output`.
- `xxd`: Parameters are identified by prefix (the ones starting with `-r` are all restored), and only accurate and safe writing methods are accepted; xxd will no longer parse parameters after the first file name.
  The following words are the output files, so there is at most one positional parameter.
- `command -v`/`-V`: Only inspects name resolution results. `command <program>` is still stripped by the wrapper and evaluated by the program itself.
- Windows query: `dir` is the same as `ls`, no parameters are required (CMD dir and GNU dir have no write options); `findstr` only recognizes the `/` switch,
  `/F:`,`/G:`,`/D:` The value is UNC Reject when path;`where` Only recognize `/R <Table of contents>`,`/Q`,`/F`,`/T`;
  `whereis` is released according to the parameter list. None of the three accept unknown parameters starting with `-`.
- Do not release `printenv`: it will bring all environment variables (including API key and token) into the model context.
  Keep the same boundary as `echo $TOKEN` and `env` that require approval; only checking a single variable may also read the key.
- git: `git --version` only releases the exact state; `git log` supplements `--follow`, `-L`, `-i`, `--not`, etc.; adds `git ls-tree`;
  `git grep` supplements `-r`, `-I`, `-m`, `-p`/`-W`, etc., and does not accept `-O` (paging program) and `--textconv`.
  The write check for git only looks at the global parameter area before the subcommand: `-c`/`-C` after the subcommand (`git grep -c` count,
  `git diff -C` (find copy) is determined by the subcommand parameter list. `git -C`, `cd && git` still refuse.

Wildcard: The policy only sees the argv before shell expansion. `tar`, `unzip` (including `unzip -Z`), `zipinfo`, `iconv`, `xxd`
The read-only conclusion depends on the shape and number of parameters. Any word with an unquoted wildcard (`*`, `?`, `[...]`) is not considered read-only.
The reason is that the expanded file name may become an option (`--checkpoint-action=exec=...` to let tar execute the program, `-o` to let iconv write the file),
There may also be an additional positional parameter, which is used as the output file by xxd. Patterns in quotes (such as `tar -tf a.tar '*.md'`) are not affected;
brace expansion has been rejected as a dynamic word at the parsing level. 2026-11-14 Used GNU tar 1.35 to reproduce `tar -tf - *` execution program,
`xxd *.bin` overwrites the second file. `findstr`, `where`, `dir`, `whereis`, `command -v` have no write or execution class parameters,
Not subject to this restriction.

The parameter syntax of `tar` and `command` cannot be expressed in the safe flag table, and is placed in the direct argv branch like `find` and `printf`.
The general parameter parser is not changed. This list is not used when `cmd`/`legacy-shell` is selected at runtime. Instead, the CMD read-only policy is determined according to CMD syntax (see 04-bash.md);
The git branch of the CMD strategy reuses `isGitReadOnlyCommand` and `hasDangerousGitGlobalOption` in this list, so the new form of git
(Including "write check only looks at the global parameter area") also takes effect under CMD; other new commands only take effect for POSIX dialects such as Git Bash. See `core/tests/bash-permission.test.ts` for regression.

## Project-level command prefix permissions

The command prefix registry and the readonly policy mentioned above in this document are two independent layers: the former only determines user selection
Which action scope is recommended to be saved when "Always allow this project", the latter only determines whether an invocation does not require approval.
No prefix registry hit can promote the command to readonly.

The prefix resolver reuses the same `unbash` AST. Safe simple invocation available during build Fig registry
Skip known global option/value and save executable + stable subcommand/action as
`"<prefix>:*"`; path, URL, file parameters and transient args do not enter prefix. The wrapper can have up to two layers,
Keep the wrapper and the user's original executable token when saving.

The complete command exact after trim is saved uniformly in the following situations: parsing failure, dynamic substitution, redirect,
Unknown compound node, token that cannot be serialized unambiguously, dynamic env assignment, and no stable action
Boundary high-risk shell/delete/privilege modification commands. Each invocation of the compound command requires approval and is generated independently.
Rules, up to five; if more than five, the entire string of exact will be returned.

When matching, first check the complete raw exact, and then do token-boundary prefix/wildcard on AST-safe invocations
match. `allow` is only true when all invocations requiring approval are covered by the rule set; either `deny`/`ask`
invocation is established upon hit. Thus `npm run:*` must not match
`npm run test && rm -rf ...`, but multiple allow rules can jointly cover a safe compound command.

The complete protocol, storage and UI design can be found in
`docs/superpowers/specs/2026-07-13-bash-command-permission-registry-design.md`.
