# Bash Command Permission Registry Design

## Background

Current Project Level Bash "Always Allows" to Complete `input.command` It's written as a document rule. Even if the rules are used. `:*` suffix, matching still occurs on the original string, neither stable re-use `pnpm run lint --fix` and `pnpm run lint --reporter=dot` Common action, maybe. `npm run:*` Error Overwrite `npm run test && rm -rf ...`.

This design distinguishes between two separate categories of responsibility without confusing them:

- I'm sorry, but I'm not sure if I'm going to be able to do this. `@withfig/autocomplete` Specs and built override provide commands, subcompand, option shapes for stabilizing actions;
- Bash readonly policy: determine whether input is automatically read-only and continues by PixCode Existing data-driven Bash policy responsible.

I can't read the order. I am not sure if I am going to be able to make a decision on the scope of the mandate.

## Objectives and non-objectives

Objectives:

- Upgrade Bash project-level authorization from full command string to AST Perceptive stability;
- (a) Each of the compunded commands is subject to approval, and cannot be executed with an authorized prefix;
- Suggestion becomes possible mission fact, desktop, mobile, refresh and TUI (b) Demonstrating consistency;
- Continue `permission/ruleset` JSON and `PermissionRuleValue`, do not add SQL migration;
- Keep old example, `:*`, Wildcard and tool-only Rule is readable and does not have a mass extension.

Non-target:

- Do Not Use LLM Ripping prefix;
- Do Not Add session/global permission scope;
- Do not provide a privileges management page or edit a pactor input;
- Do not bring Fig packageage or specs in CLI Run-time;
- This round doesn't make a real cell phone network. E2E, does not change the boundaries of the desktop continuous with mobile replayable.

## General data stream

```text
build/dev only
@withfig/autocomplete@2.692.3
        |
        v
deterministic generator ---> compact generated registry ---> pixcode.cjs / SEA
                                  |
runtime                           v
Bash input ---> unbash AST ---> permission rule policy
                                  | evaluator + suggestions
                                  v
PermissionService ---> permission.requested durable event
                                  |
              +-------------------+--------------------+
              |                   |                    |
              v                   v                    v
 desktop-continuous       web-remote-replayable   TUI approval
 PermissionDialog         snapshot / gap restore  read-only scopes
              |                   |                    |
              +-------------------+--------------------+
                                  |
                                  v
                    option.response.permissionUpdates
                                  |
                                  v
              local_setting(permission/ruleset JSON)
```

Relay, desktop main, host Bridge and UI pass or display only surrogate, without re-defuncting Bash. Cell phone. `/remote` Continue the attach desktop already shared host; Operation snapshot is still held by host runtime, without sinking to business status relay/main, do not replayable into desktop continuous main link.

## Build Period

### Input and Output

Generating period precise fixed `@withfig/autocomplete@2.692.3`. Gui root specs, keep only:

- command/subcommand Name and names;
- (a) whether or not to consume parameters;
- It's from Argument. `isCommand`,`isModule`,`isVariadic`,`isOptional`,`isDangerous`;
- file/folder Path template information.

The generator is compact. tuple/Short field encoding, sorting stable, unwritten time stamp, head record Fig version, input Hash, skip statistics and ISC attribution.`registry:check` Compares bytes after a temporary directory is regenerated and checks uncompressed products up to 3 MiB. CLI bundle, desktop-agent and SEA Test must prove that the Fig package file is not read while running.

Inline policy complement wrapper specs, recursive limit and depth overrides, including `git push`, `docker`,`kubectl`,`aws`,`az`,`gcloud` Wait for the action boundary that cannot be extrapolated by general spec depth alone.

### Prefix resolver

Resolver reuse `unbash` AST, not raw string for shell token guess:

1. Only safe listings; Parsing failed, redirect, command/process Substigmatization, subsell, function, loop, condition, case, here-doc or the unknown dynamic node backslides the whole string.
2. Known global option skips itself and its parameters before searching for subcommission; path, URL and normal file parameters do not enter prefix.
3. wrapper up to two layers, decrypts to total depth up to ten layers. Prefix to save wrapper and user original token; Only registry lookup can use basename, which does not allow for a static extension of the absolute path.
4. Static env agreement only name/value It is possible to retain it without any ambiguity; Dynamic or unknown attachment exit.
5. If a high-risk command, such as shell interpreter, delete/authorise modification, does not stabilize the action boundary, then back off.
6. Any prefix token with blank or non-unequivocal sequence retreats.

Stable prefix continues to exist `ruleContent: "<prefix>:*"`. Exact save the entire raw commd after trim. (a) Compund common save multiple separate rule, without merging the maximum public prefix, up to five; Overceeding the upper limit to back down the whole string of example. The auto-allocation that has been allowed by readontly policy does not generate redundancy lasting rule.

## Permission Rule Policy

`ToolEntry` Add Optional `resolvePermissionRulePolicy(input, runtimeContext)`, returns:

- For the whole group allow/ask/deny evaluator of rules;
- This project level allows recommendations `PermissionUpdate[]`.

`PermissionService` Still tools have nothing to do with it. No custom evaluator tools used exact/wildcard Logical; Bash evaluator first check the whole raw exact, then AST Press input when safe token-boundary prefix/wildcard Match.

```text
ruleset priority
  deny: any required invocation matched -> deny
   ask: any required invocation matched -> ask
  plan: existing plan-mode precedence
 allow: every required invocation covered -> allow
  else: ask
```

Security not variable:

- `npm run:*` Matches a single `npm run test --watch` I can't swallow it. `npm run test && rm -rf ...`;
- Allow rules can be used together to cover more than one input; (a) One of the fewer items remains to be asked;
- deny/ask (a) Any intervention shall be effective by the stroke;
- redonally involuntarily overwrited, but does not generate surrogate;
- AST Unsafe time prefix/wildcard (a) A complete Raw example is still hit without being released;
- tool-only History rule maintains the original full-tool authorized semantic;
- plan-mode Not because Bash evaluator changes.

## Durable profile and protocol

`suggestedPermissionUpdates?: PermissionUpdate[]` Accession:

- `PermissionBrokerRequest`;
- `PermissionRequestedPayload`;
- `PendingPermission`.

calculation before entering a broker, and with `permission.requested` Together, you can write. v4 Mission option add optional raw `response`; New snapshot as carried allow-project No, no, no, no, no. `response` still apply the option kind map allow/deny, and generate actual cases for the old pending Bash request. `buildProtocolPermissionOptions`, desktop and TUI No longer deduces rules from input.

## Storage and History Compatibility

No new tables, no upgrades SQL migration, no changes `local_setting.schema_version`:

- Continue writing under project scope `namespace=permission`,`key=ruleset` It's... JSON;
- `PermissionRuleValue` Hold `toolName + ruleContent`;
- (a) ruleset version to present value;
- Keep the old exact as it is and match it with full raw as it is;
- Old `:*` ♪ And wildcard ♪ ♪ Bash, change ♪ AST-safe evaluator, no more raw startsWith compound;
- tool-only I'm sorry, I'm sorry, I'm sorry.
- ruleset only rewrites the historical authorization through the existing path when the user has added the authorization, without mass migration and without silence;
- `0003_backfill_permission_local_setting` The results are not rewritten.

## UI with TUI

Desktop `PermissionDialog` Read only one to five displays under the " always allowed " option:

- Prefix: Use `pnpm run lint …` (b) To replace the "subsequent same order no longer asks" auxiliary text file with no additional display of the "command prefix" label or frame packaging; Multiple prefix line-by-line presentations, with automatic line breaks for narrow screens and ultra-long consecutive text;
- Exact: Do not repeat this command card in the authorization option; The actual command is shown by the preview of the above tool, complete `ruleContent` Save only in options response and endurance, without writing to scope DOM,`title` or ARIA (a) Documentation;
- Compund: multiple prefix line-by-line presentations, not merged; No repeat displays;
- Use monosspace, existing semantics and popover/input Tokens, compatible with bright/dark themes and cell phone width; Any single scope display text must have a fixed character ceiling and cannot be allowed here-doc, an inline script or the creation of content for high permission options.

Do not add free editing input, keep optionId, digital shortcuts, arrow keys and focus behaviour. All existing locale add scope file. TUI Displays the same read-only list and returns directly to the list with which you are carrying.

## Overwrite & Crop

- `BPR01`: stable prefix display, persistent and different transport args reuse;
- `BPR02`: sibling action and partially overwrite still asking;
- `BPR03`: dynamic/redirect/parse - No, no, no, no.
- `BPR04`: legacy exact,`:*`, wildcard, tool-only Re-incompatibility with the database;
- `BPR05`: durable event, refresh/snapshot/replay and allow-project No damage;
- `BPR06`: TUI With desktop suggestion/response Unanimously.

Regular desktop E2E Use one. `pnpm run <script>` Representative BPR01/BPR02 users closed and extended to existing refresh-permission Case Representative BPR05. I don't know what you're talking about. TUI, registry/build Use a certainty unit or integration test, not inject vulnerability GUI Status. This round of cuttings is a real network. E2E: certificate field undamaged with v4 schema, projection and replay snapshot, cannot be claimed as mobile shared-host The real network links are covered.

## Logs and Privacy

Production logs allow only the recording of registry versions, the type of result generated, and the number of rules. Bans original log, complete `ruleContent` or scope text; HF resolution details can only be developed `debug`, and similarly avoids the output of sensitive parameters.
