# 15 Provider Refactor Unified releaseverify

> State: Abandoned (no longer as an independent Todo)
>
> The date of the event is 2026-08-25
>
> Current ruling: Concentrate save on the pre-verify range, not executed; do not block the structural cutoff of Todo 12 14.
>
> The following is the list of the official languages of the Republic of Kazakhstan: [`../plan/plan.md`](../plan/plan.md) [`../plan/02-provider-automation-proof.md`](../plan/02-provider-automation-proof.md)
>
> The following is a list of the most commonly used names in the country of the country of origin: [`../design/design.md`](../design/design.md) [`../design/registry/configuration.md`](../design/registry/configuration.md) [`../design/registry/runtime.md`](../design/registry/runtime.md)

## 0. Task positioning

This file retains the releaseverify range record on the history, but is no longer used as a standalone entry point. Current does not arrange for its implementation or verification; if subsequent access needs to be blocked, a dedicated Release Checklist/Todo should be re-created based on the release process and final staging baseline at the time, rather than restore the original file.

If the history of verify has been compromised, the discovery problem is dealt with by the following rule:

1. Both designs are clearly not implemented: first fix the failuretest, then make the minimum Bugfix;
2. Design undefined or actual services cannot meet the existing contract: stopverify and request judgment;
3. Environment, account or external service failure: save evidence and mark blocker without disguising it as a product failure or green result;
4. The project that has not received actual evidence remains pending, not replaced by type check, fixure check or mock result.

## 1. Verify the scope

### 1.1 Provider Key E 2 E

The following four pending cases remain current, restore Todo to complete manual review, official replay, promotion and Docker admission:

- Identification of the same model ID, different Provider ID/Base URL;
- Provider Registry cold start prewarm with first request endpoint;
- Off-Peak foreground Successor of the Provider/Request Auth of Subagent;
- Provider visibility, Model enabled/integrity filtering, and Built-in-wins re-naming and sequential projection.

Verify sequence is fixed to:

```text
fixture contract check
        |
        v
pending replay + artifact review
        |
        v
human confirmation
        |
        v
promotion dry-run + apply
        |
        v
case-local replay + default replay
        |
        v
single-spec Docker admission
        |
        v
conversation Docker preset
```

### 1.2 Three types of real access links

#### API Key

- The Personal API Key and Endpoint coverage are final;
- `api.type/baseURL/access` from Effective Provider is originally entered into ModelFactory/Adapter;
- Providers who lack API keys cannot access the executable registry;
- update Config only affects the later created Model, which has been created Model to remain frozen;
- The request is not re-read from the Legacy Provider Store or the old CLI Config.

#### Account

- Account Built-in Overlay only deals with the account provider of PixCode Built-in declaration;
- Start,Individual,Team Plan using structured `family/planKind/accessId`, Team Scope matched to existing agreements;
- The rights interface does not cover `builtinModelIds` until the model set is returned; continue to use Built-in members when not returned;
- Personal Overlay continue is finally in effect;
- Dynamic credential is on-demand, without providing config, and the service end continues to take the final authorization decision.

#### Request Auth

- Config only save `access.type = "request-auth"`;
- Request Auth Source is only used as a model for depending on installation;
- Returns type authenticationerror before network IO when the execution period materials are missing;
- Request Auth is not entered into Personal Config, Registry View, Session Snapshot, persistence or log.

#### Reasoning and Verifying

- verify DeepSeek Anthropic's re-release of the standard playback using canonical reasoning;
- The synthetic empty-thinking, model ID hardcode or Compatibility Config are not retained.
- If there is a separate protocol issue on the server, the issue is resolved as a new Adapter contract issue, and the deleted general-compatible container is not restored.

### 1.3 History configuration and persistence

- The newly installed Registry is normally created using Built-in + Empty Personal + Current Account;
- The old `.pixcode/v2/config.json` created a hash backup of content before the same pathmigration, and then replaced the atomic version with the formal version Personal Config;
- The old `model-providers.json` is a one-time read-only source, unmodified, and does not re-enter the Registry;
- Custom Provider's explicit user fact is that the entire migration to Personal; Built-in Provider is only a manifest difference in user migration;
- Legacy `modalities` and the released flat packed capabilityfield are importer-only private border conversions, not current Config/Runtime;
- Catalog enrichment, Preset, remote static model facts and specific model hardcode are not consolidated into Personal;
- When migration, backup, analysis or complete validation failure, the original file is retained without creating a new configuration;
- The official `schemaVersion` file is only in the adjacent version migration, and does not re-enter the unversion Legacy importer.
- Restarting non-repeated migration, old file remains uncovered and established Personal Config;
- The Account Personal Coding Plan Key is responsible for the separation of the one-time Credential Store migration from the Provider Config migration.

### 1.4 Release product launches with cross platform

- The desktop development environment and release packages can both locate `config/provider/pixcode-builtin.json`;
- CLI/TUI/SEA can be embedded in an asset or explicitly path-logged and read the same Built-in Config;
- Server builds can be started using embedded assets or supported explicit environment variables;
- MacOS, Windows, Linux all use the `.pixcode/v2/config.json` of the current environment, and verify path, permissions, file locks, atomic writing and watcher behavior;
- `PIXCODE_DATA_BASE_DIR`, test isolation directory and explicit Built-in/Personal paths do not result in cross-Environment contamination;
- The Config/Registry lifecycle is consistent with cold start, normal restart, configuration update and failure restore.
- Product packaging does not miss Built-in Config, nor does it carry an authentic API Key or testcredential.

### 1.5 Is finally released

- Provider Node Services Bootstrap Core Adapters Shared Desktop/UI oriented test
- The roots of `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check` and `pnpm test:unit`;
- The release of the game is also supported by the release of the game.
- The official replay and Docker suite of the E 2 E has been promoted;
- Legacy/Hardcode/ Second fact source mechanics to zero check;
- Release Candidate record summarizes submit, environment, command, artifact, known restrictions and blocker.

## 2. Equivalent quality

The new installation is consistent with the historyupgrade, but does not necessarily mean that the two have the same configuration. History users may have API Key, custom Provider, custommodel and explicit coverage. The correct caliber is:

> Under the same premise as the Built-in version, accountstate and user explicit intent, the direct writecurrent Personal Config and the Personal Config derived from the previously released configuration migration should be analyzed to produce an equivalent Effective Provider/Model and form an equivalent request assembly.

migration retains only the fact that the old file is explicitly expressed and attributed to the user, and does not seek to copy the old system that was accidentally exported via Catalog, Preset, Remotesync or model name hardcode Effective Snapshot.

## 3. Relation to other Todo

```text
Todo 12: Selection The final validation is back in place
        |
        v
Todo 13target Host / Environment Selection authority
        |
        v
Todo 14: Factory,MCS,Legacy DTO And the dead code machine goes to zero
        |
        v
Todo 15The historical draft, which has been abandoned, has been rejected.
```

- Todo 11 remains an independent draft; whether or not to implement an alternative ruling is not decided by thisverify Todo;
- This section only retains the periodic relationship at the time and cannot be used as a current execution order or acceptance of the commitment;
- The unit test and mechanical acceptance of the Todo 12 aluminum 14 have been completed respectively;
- The subsequent releaseverify does not restore the original file, but is changed by the final release checklist as defined by the baseline at the time.

## 4: Clearly excluded

- Remote Provisioning, remote settingsedit and configurationsync;
- New Provider/Model product capability or Access Type;
- The following are the parameters of the agent, such as `modelContextBudget.strategy`;
- Modify the Account plan, rights interface or service end authentication product semantics;
- Queue, Goal, Background, Restorestate or mobile replayable new designs;
- Change the fact that a PDF/Audio Built-in configuration has been confirmed;
- To allow verify to pass and restore the Legacy Catalog, Preset, RemoteModel facts or specific models running hardcode.

## 5. Restore the execution conditions

The following conditions are met:

1. Todo 12 14 has been completed or has been made clear that this release does not contain any of these and record the risk;
2. The on-line branches have been integrated into the target staging baseline, and the structure has been changed to a freeze-up period;
3. Desktop graphics environment, Docker daemon, platform builders and testaccount/credential required are available;
4. Article 4 pending E 2 E Human review Personnel and artifact save location specified;
5. The authentic service verify the account, quota, environment and logrule used;
6. The bugfix of verifyfailure is responsible for the design decision process, and temporarily changes the quality after the result is not achieved.

## 6. Finished definition

1. All three categories of Access have proof of a true or equivalent isolation environment request;
2. The results of all new installations, historyupgrade, restart and configurationupdate are verifiable;
3. Desktop, CLI/TUI/SEA, Server and Target Platform Release products can actually load the same Provider/Model;
4. Four Provider E 2 E Complete the manual confirmation, the official replay and the agreed Docker admission;
5. The full release ban was passed, and all failures were explicitly attributed to the government.
6. No green writing on environmental issues, pending cases or unexecuted projects;
7. Release Candidate Acceptance Record supports decisions to download, roll back and delete legacy importer afterwards.
