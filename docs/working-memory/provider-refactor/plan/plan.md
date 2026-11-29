# Provider rebuilds the overall plan for online closures

> state: Phase A is complete; phase B automation implementation is complete, key E 2 E awaits artificial access
>
> Recently updated: 2026-08-25

## 1. Planned location

The Provider rebuilt target architecture and Todo 00 to Todo 10 have been completed. The program no longer designs another set of Provider architectures, nor reopens the resolved issues; it is responsible for moving the current major branches from the implementation of the plugin to the completion of the plugin that can be accepted as a Release Candidate plugin.

Subsequent work unification was divided into four categories and was carried out in the following order:

```text
current Provider Reorganization of branches
        |
        v
A. merge the latest staging
        |
        | The only integrated baseline
        v
B. Automation testing and lockdown
        |
        | The machine is able to continuously prove that key links are correct
        v
C. Verify the real environment and release objects
        |
        | Proof of the availability of build products, accounts and upgradepath
        v
D. Completion of the project and documentation
        |
        v
Provider Refactor Release Candidate
```

The detailed planning, impact and verification lists for each stage are compiled before the start of each stage. This general plan only fixes the major directions, phase boundaries and completion criteria to avoid prior written deadline for specific repair schemes when no proof of operation has been obtained.

## 2. General principles of the law

1. ** The merger result with the latest staging is the only accepted baseline. ** The current branch's result passed separately cannot replace the final merge treeverify.
2. ** Retaining the single Provider/Model architecture that has been formed. ** merge and repair cannot be reintroduced into the old Provider Registry, Model Connection Port, ModelRef, Runtime capability map or policies that are hardcoded to the specific model.
3. **Code repair continuesetest is done. ** Regression of the new discovery is first fixed in single-setting or E 2 E, then modified production code.
4. ** Automationverify is separate from authenticverify. ** Single-test and type check proving static contract; formal products, real accounts and real upgrade data proving systems are available, and cannot be interchangeable.
5. **Failure must be clearly attributed. ** Key test failures can only be fixed, or proven to be a baseline and form clear processing conclusions on the latest staging; cannot be silently ignored due to the occasional, historical presence or temporary difficulty in reproducing them.
6. **From phase to phase. ** The first stage is a stable result and the next stage is a proof-of-concept phase, which avoids merge staging, modifying lockdowns, and eliminating attributable baseline problems while checking the actual account.
7. ** Do not expand the scope of the restructuring. ** Remote Provisioning, ordinary taskqueue, model selection lifecycle, `modelContextBudget.strategy` and new product capability are not included in this plan.

## 3. Stage A: merge latest staging

### Target

The latest `origin/staging` product modifications and infrastructure modifications are absorbed into the current branch, forming the integrated baseline that is used by all test and realverify.

### Main work

- Updateremotereference and confirm both submission differences.
- The newest staging.
- Conflict-by-conflict text is resolved according to current Provider Design, not by simple selection on either side.
- Reviews automatically merge but simultaneously modify protocols, authentication, session, trajectory, telemetry and UI files.
- Re-scan outdated Provider/Model abstract, old capability projection and specific model hardcode, confirm staging does not bring the old link back to production code.
- Running rapidly discovering and integrating destructive type checks, single-point checks and static checks.

### Current known boundaries of semantics

- Host to Worker only sync Account Provider Config, and cannot restore full Local Provider Registry sync.
- The staging new cold-open telemetry can be maintained, but cannot be relied upon to restore deleted `modelProviderService` UI.
- In staging, the new model facts must be entered into existing Built-in Provider Config or Built-in Model Config Rules, without the remote or running fact source being added.

### Completion of the standard

- The latest staging has entered the current branch.
- All conflicts are resolved by design semantics and are protected by test.
- The mergeworkspace is clean and quick to pass.
- The old abstract and specific model hardcode remained zero.

## 4. Phase B: Automation testing and access restrictions are being completed

### Target

The automation system can actually cover the core implementation of the Provider rebuild and can prevent Core, Adapter, Bootstrap or physical Built-in Config regression from entering the release process.

### Main work

- Added the permanent test of the direct loading real `config/provider/pixcode-builtin.json`, through the verification Provider member, Model Rule resolution and Effective Model Config integrity.
- The real built-in Config demonstrates that the three paths of API Key, Account and Request Auth can be used to access the Adapter through Resolver, Registry, ModelFactory.
- Auditing the use of the same Active Model by Common Request, Compact, Memory, Subagent and Off-Peak only fills in the missing test breakdowns.
- After validation and manual review, the provider's identity, registry, cold start, time of the agent and candidate are filtered through four key E 2 E.
- Running Provider reconstructed the associated package with a targeted typecheck, test and full-volume regression; environment issues are recorded separately, not extended to full warehouse infrastructure conversion.

### Completion of the standard

- Provider reconstructed core packets typecheck and key test can be performed steadily in a supported warehouse environment.
- The most recent integrated tree key kits are all approved.
- All remaining failures have reproducible evidence, explicit attribution and written treatment of the conclusions.
- The integrity of the physical Built-in Config is protected by permanent test and no longer relies on manual script auditing.

## 5. Phase C: Complete verify the real environment and release objects

### Target

The new architecture is designed to demonstrate that real releases, real accounts, real service endings and real history data can work according to the new architecture.

### Verify the link

```text
Source code and Built-in Config
        |
        +--> Desktop Official productsmacOS / Windows / Linux)
        |
        +--> Standalone CLI / SEA
        |
        +--> Server / Remote bundle
        |
        v
Installed and cold started
        |
        v
The truth Provider / Account / Request Auth
        |
        v
Model request, error handlingUsage Upgrade with history data
```

### Main work

- build and install desktop, standalone, cli, server and remote official products.
- Verify all products are positioned and loaded `pixcode-builtin.json`.
- The key providers verifyconfiguration, connectivity check and model request using real API key providers.
- Use real Start Plan, Individual, Team and Off-Peak account veriylogin, refresh, withdraw, account switch, dynamic Request Auth and service end rejection behavior.
- Verify common request, Compact, Memory, Subagent, and time-to-task with the correct Provider, Model and Access context.
- The history usage query and release boundaries are used to verify the real historyydatabase schema migration, history usage query and rollover boundaries.
- The key is to run the Provider Desktop/CLI E 2 E.

### Completion of the standard

- The official products of the support platform can be installed, started and executed modelrequest.
- Verify the key path of the API Key and the account type Provider via the real service terminal.
- History data upgraderesult is correct, release and rollback boundaries are clear.
- There is no Provider Contract that can only be created in a single test fixture, and cannot be created in a real deployment.

## 6. Phase D: Completion of the project and documentation

### Target

delete is no longer a residual structure with real responsibilities, allowing code, Feature Graph, Design, Implement Record and release to conclude that the same system is already in place.

### Main work

- Cleanup only packs ModelFactory, but retains the Runtime External of the man-made start/destroy state.
- Cleanup `official` and others have been removed from the Provider Config domain.
- The source of deleted symbols, call chains and capabilities in update Feature Graph.
- The history review, roadmap and research failures are clearly marked as historical evidence to avoid conflict with the completed state.
- Fixing format, unused export, expired comments and other code hygiene issues.
- Explain the compatibility of the legacy importer's version window, withdrawing conditions and subsequent delete responsibility.
- The final test, verification, known limitations and release risks are summarized to form a Release Candidate acceptance record.

### Completion of the standard

- There is no second set of Provider/Model business semantics or lifecycle reserved for the old architecture in the production code.
- Feature Graph and current design are consistent with the production code.
- Legacy borders have clear reasons and withdrawal conditions.
- The final submission is complete release access, workspace clean, and release proof can be verified.

## 7. Has been confirmed as not being a problem-solving issue

- The current Built-in Model Config does not set `support_pdf` or `support_audio` settings to `true`, which is a confirmed configuration fact, not a pending decision in this plan.
- legacy `modalities`, `supportsImages`, `supportsPdf`, `supportsVideo` is only allowed to exist at the single-time importer/reader boundary; it is not produced as a binary unless it re-enters the official Config, Registry or Runtime.
- Remote Provisioning and Remote Settingssync are independent product capabilities, not included in this Provider Refactor upstream shutdown.

## 8. The next step

Phase A has been completed according to [`01-staging-integration.md`](./01-staging-integration.md). The permanent test, Runtime coverage audit and full-scale regression of phase B have been completed in accordance with [`02-provider-automation-proof.md`](./02-provider-automation-proof.md); the fixture contract for the four key E 2 E has been approved, but still requires manual review, and the official replay with Docker admission is completed with an Xvfb or Docker environment. The ban was not disguised as a formal coverage until it was completed and was not entered into Phase C.
