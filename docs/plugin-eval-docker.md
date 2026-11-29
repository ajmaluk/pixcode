# Fully Automated Docker Plugin Evaluation Tutorial (Starting from GitLab Source)

> Status: companion to the `pixcode plugins` subcommand MR (`docs/cli-plugins-command-parity.md`).
> Directory: `docker/plugin-eval/`. Evaluation orchestration and scoring criteria live here; the CLI core is unaware of evaluation.

## Goals and Boundaries

- Use the headless CLI (`pixcode --prompt ... --output-format stream-json`) in Docker to fully automatically evaluate plugins:
  built-in plugins + the full official PixCode marketplace, one disposable container per task, with a real model.
- The image is built from GitLab source, and all official marketplace plugins are installed into the image at build time; at runtime, only the plugin under evaluation is enabled according to the task allowlist.
- Not included: multi-turn conversations, manual scoring, or storing results in a database. Scoring goes only to the layer of "whether a skill was called, whether files were produced, and whether the reply contains keywords";
  finer quality scoring can be extended externally by reading `events.jsonl`.

## Overall Flow

```mermaid
flowchart LR
  subgraph build[Image build (once)]
    A[GitLab source<br/>ref = staging / MR branch] --> B[pnpm install<br/>--filter @pixcode/cli...]
    B --> C[Build pixcode.cjs]
    C --> D[runtime image<br/>node + pixcode.cjs]
    D --> E[plugins marketplace update<br/>+ install all official plugins]
  end
  subgraph host[Host (once)]
    F[~/.pixcode/v2 login credentials] --> G[prepare-auth.mjs<br/>re-encrypt + hard-code model selection]
  end
  subgraph run[One container per task]
    H[task.json] --> I[disable --all<br/>enable allowlist]
    I --> J[Assert enabled set == allowlist]
    J --> K[pixcode --prompt<br/>stream-json]
    K --> L[summary.json<br/>events.jsonl / workspace]
  end
  E --> run
  G -. read-only mount .-> run
  L --> M[summarize.py suite<br/>report.md]
```

## Prerequisites

| Item                | Requirement                                                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker              | 20.10+, BuildKit enabled (default); can pull `node:24-bookworm-slim` and access GitLab, the npm registry, and `pixcode.uthakkan.in`                                                                                                                           |
| Host tools          | bash, jq, node ≥ 20 (to run `prepare-auth.mjs`), python3 (to summarize reports)                                                                                                                                                                               |
| GitLab access       | A private repository needs a read-only PAT (`read_repository`); when `--token-file` is not given, the script tries in order the `GITLAB_TOKEN` environment variable → the PAT logged in to `glab` → `git credential fill` to obtain locally saved credentials |
| PixCode login state | Local PixCode is logged in and has a usable provider/model selected; the evaluation container reuses these credentials                                                                                                                                        |
| Tested source       | The ref must already contain the `pixcode plugins install / disable --all` subcommands (staging after the subcommand MR is merged, or that MR branch)                                                                                                         |

## Step 1: Build the Image

```bash
# Default ref=staging, image tag = pixcode-plugin-eval:<ref>
docker/plugin-eval/bin/build-image.sh

# Specify a branch, use a proxy, and explicitly provide a token file
docker/plugin-eval/bin/build-image.sh --ref feat-cli-plugins-parity \
  --proxy http://127.0.0.1:7890 --token-file ~/.secrets/gitlab-ro-token
```

What the build does:

1. The `source` stage runs `git clone --depth 1 --branch <ref>`. The PAT is passed through a BuildKit secret as a `git config http.<host>/.extraheader`
   Basic header (`oauth2:<token>`) that exists only within that RUN and does not enter image layers; after cloning, `.git` and `.gitconfig` are deleted.
2. The `builder` stage runs `pnpm install --frozen-lockfile --filter "@pixcode/cli..." --filter pixcode`, then builds in the order of the repository script
   `scripts/build-desktop-agent-cli.mjs`: shared-types → contracts → core → adapters → i18n → telemetry → bootstrap → cli.
3. The `runtime` stage carries only `node + pixcode.cjs + jq/python3/git/ripgrep` and runs as the uid 10001 `pixcode` user;
   `HOME=/data`, `PIXCODE_DATA_BASE_DIR=/data`, `PIXCODE_STORAGE_DIR=/data/.pixcode`, and `PIXCODE_BASE_URL=https://pixcode.uthakkan.in`.
   Built-in plugins are not inside `pixcode.cjs`; the CLI looks for their roots in `packages/<name>-plugin` beside the entry file, so the builder stage stages
   the four pure-content built-in plugins document-skills, pixcode-guide, skill-creator, and restore-legacy-sessions into `/opt/pixcode/packages/`;
   likewise, the built-in provider catalog `config/provider/pixcode-builtin.json`, which the CLI must read at startup, is placed in `/opt/pixcode/provider/`.
4. At build time it executes `pixcode plugins marketplace update pixcode-plugins-official`, then runs `plugins install` one by one for entries in `list --available --json`
   with `installed == false`; the baseline list is stored in `/data/plugins-baseline.json`.

At the end of the build, the script prints the tested source ref@sha and the number of plugins baked into the image (currently 19 from the CDN marketplace + 4 built-in = 23).

## Step 2: Prepare the Credential Directory

```bash
# See which providers are available locally
node docker/plugin-eval/bin/prepare-auth.mjs --list-providers

# Generate the credential directory for containers; provider may be a name or id, and model id and reasoning level must be given explicitly
node docker/plugin-eval/bin/prepare-auth.mjs --out ./.pixcode-eval-auth \
  --provider ZAPI --model GLM-5.3-Highspeed --reasoning max
# At the end it prints: export PIXCODE_EVAL_CREDENTIAL_SECRET=...   (copy and execute it)
```

Why `~/.pixcode/v2` cannot simply be copied into the container:

- Values in `credentials.json` are encrypted with aes-256-gcm, and the default key is derived from `platform:homedir:username`. All three change inside the container, so a direct copy necessarily fails to decrypt.
  The script decrypts on the host with the local key, then re-encrypts with `PIXCODE_EVAL_CREDENTIAL_SECRET`; at container runtime, the same value is passed in as `PIXCODE_CREDENTIAL_SECRET`.
- Headless model selection reads only `config.defaultModelSelection` in `provider_config.json`, and it must be in the full
  `{providerId, modelId, options.reasoningLevel}` form. When `reasoningLevel` is missing, the CLI silently falls back to the first model of the first provider,
  appearing as an inexplicable 422 or the wrong model name. The script hard-codes the selection to eliminate this class of drift.
- API keys for self-built providers in `provider_config.json` are plaintext. The output directory is written with 0700/0600 permissions and mounted read-only into disposable containers; do not commit it and do not `COPY` it into the image.

## Step 3: Write Task Files

One JSON file per task, placed in a directory (see examples in `docker/plugin-eval/tasks/`):

```json
{
  "id": "finance-budget-variance",
  "plugins": ["run-fpa"],
  "prompt": "Use the run-fpa plugin's budget-variance skill to perform a budget variance analysis: ...",
  "timeoutSeconds": 600,
  "expect": {
    "skills": ["run-fpa:budget-variance"],
    "responseContains": ["price difference"]
  }
}
```

| Field                     | Meaning                                                                                                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                      | Task id, also the result subdirectory name and container name suffix                                                                                           |
| `plugins`                 | Allowlist. Bare name or `name@marketplace`; the container runs `disable --all`, then enables each one, and asserts that the actual enabled set is exactly this |
| `prompt`                  | Task text passed to `pixcode --prompt`                                                                                                                         |
| `timeoutSeconds`          | Hard timeout for a single run (default 900); timeout is treated as failure                                                                                     |
| `expect.skills`           | Expected `Skill` calls appearing in `tool.updated` (`payload.input.skill`)                                                                                     |
| `expect.mcpTools`         | Expected substrings of called MCP tool names                                                                                                                   |
| `expect.files`            | Expected files produced in the working directory (relative paths)                                                                                              |
| `expect.responseContains` | Strings the final reply must contain                                                                                                                           |
| `xfail`                   | When a reason is written, failure is recorded as `xfail` (expected failure) and does not count as suite failure                                                |

When a same-named directory `<id>.workspace/` exists, it is mounted read-only to `/task/workspace` and copied into the container's `/work` as the model cwd, for fixtures such as Excel and PDF files.

## Step 4: Run the Suite

```bash
export PIXCODE_EVAL_CREDENTIAL_SECRET=...   # The value printed in Step 2
docker/plugin-eval/bin/run-suite.sh \
  --tasks docker/plugin-eval/tasks \
  --out ./eval-results \
  --auth-dir ./.pixcode-eval-auth \
  --image pixcode-plugin-eval:staging \
  --jobs 2                       # Optional parallelism; --filter 'finance-*' runs only part
```

Inside each container (`docker/plugin-eval/entrypoint.sh`):

```mermaid
sequenceDiagram
  participant R as run-suite.sh
  participant C as container entrypoint
  participant Z as pixcode CLI
  R->>C: docker run (mount task.json / auth / out)
  C->>C: Copy credentials to $PIXCODE_STORAGE_DIR/v2
  C->>Z: plugins disable --all
  C->>Z: plugins enable <allowlist...>
  C->>Z: plugins list --json
  C->>C: Assert enabled set == allowlist (exit 65 if inconsistent)
  C->>Z: --prompt "<task>" --output-format stream-json
  Z-->>C: events.jsonl / stderr.log
  C->>C: summarize.py task → summary.json (verdict)
  C-->>R: Exit code 0=pass/xfail, 1=fail
```

## Step 5: Read Results

The `--out` directory structure:

```text
eval-results/
├── report.md            # Suite summary table (task / plugin / result / duration / skill / MCP tools / failed checks)
├── suite.json
└── <task-id>/
    ├── summary.json     # verdict, checks, skillsInvoked, mcpToolsInvoked, finalResponse, source ref@sha
    ├── events.jsonl     # Complete stream-json event stream
    ├── stderr.log
    ├── plugins.json     # plugins list --json at enabled-set assertion time
    ├── container.log
    └── workspace/       # Model working-directory snapshot (excluding node_modules/.git)
```

Judgment criteria: `exitCode == 0` and `turn.completed` is present, then each `expect.*` item is checked. Any failure is `fail`; failure of a task with `xfail` is recorded as `xfail`.
Whether a plugin was actually used is determined from `events.skillsInvoked`, in forms such as `run-fpa:budget-variance`.

## Known Limitations

- **Official MCP is unavailable in headless mode (to be completed on the CLI side)**: the ten finance plugins and document-skills' `image_search` declare
  `pixcode_official`-authenticated MCP; currently only agents launched by the desktop host inject the trust-source registry and identity headers, while the standalone CLI fails closed in all cases.
  As a result, these plugins have only skill-text capability in the container, without market/company data tools. The example task `finance-close-recap-mcp` is therefore marked `xfail`.
- **The model will bypass restrictions**: headless mode defaults to yolo permissions. In one smoke test, when the model could not obtain MCP tools, it used Bash on its own to decrypt
  `credentials.json` inside the container and manually curl data APIs. The evaluation container must be treated as an environment that can read all injected credentials: inject only evaluation accounts, discard after use,
  and do not reuse production accounts; when scoring, use `mcpToolsInvoked` rather than the final answer to judge whether plugin capability was actually used.
- **`PIXCODE_BASE_URL` must be set explicitly**: MCP addresses in plugin manifests are written as `${PIXCODE_BASE_URL}/api/v1/mcp/...`;
  when the standalone CLI does not inject that variable, `plugins list --json` shows `plugin_variable_missing` and the corresponding MCP is dropped directly. The image already contains the production value;
  when targeting a test environment, override it with `docker run -e PIXCODE_BASE_URL=...`.
- **Legal plugins (`legal` / `legal-global`) are marketplace plugins, and domestic legal services currently obtain credentials through environment variables**: during image build they are installed in full with the official marketplace, with no need to stage them separately in the image; therefore **only after publication to the official marketplace** can the container find them. Legal tasks are placed in `docker/plugin-eval/legal-bench/tasks/`, not in the default `tasks/`, and must be specified explicitly with `--tasks`; the default full run is unaffected.
  Domestic services such as `legal-cn` read `LEGAL_GATEWAY_TOKEN` (optional `LEGAL_GATEWAY_URL`) and do not use `pixcode_official`; before running the suite, `export` it on the host, and `run-suite.sh` brings it from the host environment into the container with `-e NAME` only when all plugins declared by the task are `legal` / `legal-global` (exact name match), so the token does not appear in command-line arguments and containers for other tasks (including third-party plugins whose names start with `legal` and tasks mixing them with other plugins) cannot read it. When it is not provided, domestic retrieval tools fail closed and prompt "legal service credentials are not configured", and skills degrade to public sources. The token is bound to a personal account and consumes quota, so use an evaluation-specific token. Tianyancha declares a `pixcode_official` remote MCP and likewise fails closed under headless mode (see the previous item). For running directly with the local CLI, including installing from a local marketplace, see `docker/plugin-eval/legal-bench/`.
- **Proxy**: the CLI's own networking recognizes only `PIXCODE_HTTP_PROXY` and does not read `http_proxy`; use `--proxy` for builds and `run-suite.sh --proxy` for runs.
- **Built-in plugins depending on the desktop base are not included**: browser-use, computer-use, ios-simulator, and android-emulator need desktop WebView,
  an independent MCP runtime, or simulators; the headless container has no corresponding base, the image does not stage them, and `plugins list` cannot see them.
- **`--plugin-dir` (session-level loading of local plugins) has not landed yet**: to evaluate an unpublished plugin, first run `pixcode plugins marketplace add <local directory>`, then `install`.

## Troubleshooting

| Symptom                                        | Where to look                        | Common cause                                                                                               |
| ---------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Build stuck at clone / 401                     | `build-image.sh` output              | No PAT or PAT lacks `read_repository`; pass `--token-file` explicitly                                      |
| `pnpm install` fails to fetch git dependencies | builder stage logs                   | git+https dependencies in the `pnpm-workspace.yaml` catalog also need GitLab credentials                   |
| Container exits 64                             | `container.log`                      | task.json is missing `id`/`prompt`, or paths are mounted incorrectly                                       |
| Container exits 65                             | `plugins.json`, `plugins-enable.log` | Plugin name in the allowlist is misspelled; same name in multiple marketplaces requires `name@marketplace` |
| 422 / wrong model                              | `stderr.log`, `summary.json.source`  | `defaultModelSelection` is incomplete; rerun `prepare-auth.mjs` with explicit `--model --reasoning`        |
| All 401 / auth_failed                          | `stderr.log`                         | `PIXCODE_EVAL_CREDENTIAL_SECRET` differs from generation time, or the local login state has expired        |
| `plugin_variable_missing`                      | `plugins.json` diagnostics           | `PIXCODE_BASE_URL` was overridden to empty at runtime                                                      |
| Skill was not called                           | `tool.updated` in `events.jsonl`     | The prompt did not name the plugin/skill; or the plugin is not in the allowlist                            |

## Verification Record

2026-09-14, macOS arm64 + OrbStack Docker 29, tested source `feat-cli-plugins-parity@bf05821832`:

| Step                                                                         | Result                                                                                                                                                                                     |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `build-image.sh --ref feat-cli-plugins-parity`                               | Succeeded; pnpm install took about 12 minutes, image was 427 MB, 23 plugins were baked in (CDN 19 + built-in 4), `plugins list --json` had no error diagnostics, and there were 121 skills |
| `prepare-auth.mjs --provider ZAPI --model GLM-5.3-Highspeed --reasoning max` | Re-encrypted 23 credential values, and model selection was written successfully                                                                                                            |
| `run-suite.sh --jobs 3` (three tasks in parallel)                            | `finance-budget-variance` passed in 22s, `builtin-docx-smoke` passed in 38s (smoke.docx 9.4 KB written to disk), `finance-close-recap-mcp` xfailed in 32s                                  |

The xfail task's model reply explicitly stated that MCP market-data tools were unavailable and stopped, without bypassing through Bash / curl; `toolCalls` contained only Skill and Agent, with no MCP tools, consistent with the known limitation that "official MCP is unavailable in headless mode".

## Evaluation Script Reuse

The in-image command surface is compatible with `claude plugin`: `pixcode plugins install|uninstall|enable|disable --all|update|validate|marketplace ...`,
and `pixcode plugin` is an alias. For parameter and behavior descriptions, see `docs/cli-plugins-command-parity.md`. The same task.json set can be reused by changing the CLI binary;
the difference is only in stream-json event field names.
