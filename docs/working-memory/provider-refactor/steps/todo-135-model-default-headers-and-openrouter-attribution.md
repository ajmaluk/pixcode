# Todo 135: Restoremodelrequest Default Header attribute to OpenRouter

state:** 2026-09-12 implementation, review and localverify completed; no real desktop/mobile/SSH joint laboratory receipt executed, no requests to external model services; ** The world is changing

### The following is the list of the countries that have signed the agreement: 2026-09-12

- Bootstrap uses `buildCliPixCodeSourceHeaders` to build the `defaultHeaders` execution environment, passing it through existing Execution Config → Model Adapter → Model Execution; not reading the Provider Registry to infer the running environment.
- Model Execution In the binding Model, the current Provider Base URL is merged with the existing OpenRouter default attribution and then merged into the user Header; neither the default configuration, Provider configuration and the already-binding Model are subsequently modified by the merge.
- Header merge repeats the same size write-in-sensitive coverage function; the request period authenticationcontinue finally covers the responsible header, without changing the request security validation, tracking and running refresh responsibilities.
- current Desktop local is inserted into the client version via `PIXCODE_APP_VERSION`; the remote startup command also transmits the variable; the protocolentry point is explicitly inserted into `sourceTitle: electron`. Continue to prioritize the behavior of the environment variables over the Worker's own version, independent CLI uses an existing version and source assembly.
- No changes to the status sync, cache, IO, protocol or persistence are introduced; desktop continuous/mobile replayable is still responsible for the original link. Title, Wiki, subtask and connectiontest are used by public model factories, not new business side headings.

## Target and root cause

Two behaviors that were leaked when restore Provider reconfigured: the general default header for the actual model request, and the OpenRouter special attribution header. Title generations are input points that have been feedback, but cannot be patched to the title alone.

The control base line is `origin/main`; the survey code is `d9b071cdae`. `e7921fb5d484d9c9d22d2e638064163fd13143a6`

- The old `createDefaultProviderHeaders()` combines source information with site attribution when constructing the Provider, allowing the user to cover the Header.
- The current `model-execution.ts`'s `toAiSdkProviderConfig()` only copies `config.api.headers`, and the public model request lacks the default source information.
- The source constructor is still in place, and the business `NodeApiClient`, security validation switching query and routing configuration query are also injected, but the actual model SDK request cannot be considered an equivalent substitute without these business exports.
- `withOpenRouterAttributionHeaders()` is still available, but the current CLI source constructor is inserted into `undefined` and will not match OpenRouter.
- Accountauthentication, custom Header, request security validation, request tracking have been independently implemented and not lost overall. `X-Client-Version` cannot replace the client version declaration of all model requests when security validations succeed.

## Requirements for correction

### 1. General default header

Reuse existing sources to build capabilities, access the public model request boundaries by implementing environment installations, and not restore old Registries, nor add to them separately in titles, wiki, subagent, etc.

| category            | Restore the default content                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| clientversion       | `User-Agent: PixCode/<version>`, the valid version of the corresponding `X-PixCode-App-Version` |
| Sources of products | `HTTP-Referer`, `X-Title: PixCode@electron/cli`, `X-PixCode-Agent: glm`                         |
| environment         | `X-Release-Channel`, `X-Client-Language`, `X-Client-Timezone`                                   |
| Platform            | `X-Platform`, `X-Os-Category`, `X-Os-Version`                                                   |

- Keeping the explicit clientversion, source and environment installation relationship, cannot mistake the SDK version or remote worker's own version as the desktop clientversion; review the existing sources of local, remote worker and independent CLI passing on.
- The original value normalization and default semantics are maintained, and the write header is not illegally exchanged; the normal version must be actually output when it is provided, and cannot be silently converted to `unknown`.
- Do not run environment header in Built-in/Personal configuration, do not new data migration.

### 2. OpenRouter attribution

- Replicate URLs that are already matched to attribution tools, and input the Provider Base URL of the actual configuration, which cannot be guessed by display name or Provider ID.
- `X-OpenRouter-Title: PixCode`, `X-OpenRouter-Categories: programming-app`; not OpenRouter is not fixed.
- Keep existing HTTPS, domain name and subdomain boundaries, and not expand to similarly named sites.

### 3. Keeping the existing combined boundaries

```text
Running environment → General default Header + Site default attribution
                              ↓
                      Provider Users Header Coverage
                              ↓
                 existingrequestauthentication / Tracking / Security validation processing
                              ↓
                       SDK Final web requests
```

- The default source and site header allow explicit user coverage; merge must comply with HTTP header size-sensitive semantics, and does not produce duplicate spelling.
- Not modifying the existing authentication, request security validation and authority relationships to which the request belongs, executing the order and downgrading rules; not creating a new set of mechanisms.
- `X-Device-Mid`, which supports shared constructors, is not included in this restore and is not sent to third-party model services due to duplicate manuals.
- The accountstatesync, model selection, UI, request, or desktop continuous/mobile replayable semantics are not changed; the mobile phone still uses the shared-host execution chain.

## Implementation and acceptance list

- [x] The final network request test that can be completed to recover the leak can be completed; the assert helper cannot be the only return value or security validation configuration object.
- [x] The public model exports cover `generateText`/flow request and three API formats; the common API Key, account path and security validationclose/degradation are covered, and the confirmdefaultversiondeclaration does not rely on security validationsuccess.
- [x] The title is generated as a focus regression; review the main session, explicit/inherited Subagent, Wiki, connectiontest, etc. entry points to go with the restored output, and by-paths to access or clear record, not business-by-business replication.
- [x] Cover OpenRouter life/death, custom Header size write coverage, missing/illegal environment values; confirm both authentication, tracking Header and request content are non-returned.
- [x] Verify the source installation of desktop local, remote worker, independent CLI, veriyclientversion and source correct; authentic environment not measured is marked as valid.
- [x] merge performs the related single-test, typecheck, lint and architecturecheck; to inject the transport/local service to capture the real SDK request, without the need for a constructor test to replace the wire assert. It's not every little change that runs a massive desktop regression.
- [x] After completion, review the two targets in step, confirm the implementation without omission, repeat implementation, and extend the identity field without additional identity, and submit the implementation and evidence.

## Implementation of results and review after completion

- Baseline: `27eba110b4`; performs freshness, architectural check passes; the re-fetched `origin/main` is still called `e7921fb5d4`.
- General Header: Existing source constructors are available through `defaultHeaders` to the public Model Execution. The Header is not built into the Registry/Built-in/Personal.
- OpenRouter: delete Bootstrap to invalid attribution calls for `undefined`; when binding model, copy the original matcher to the actual Base URL. Tests include official domain names, subdomains, pseudonyms and non-HTTPS.
- merge: extract the original request authentication size to write an unsensitive coverage algorithm, and provide default value, user value, request authentication sharing; the latter's priority remains the same. The old Model does not change the new Provider configuration, and does not string requestauthentication.
- Call Chain Review: Production of `new AiSdkModelAdapter` is limited to Bootstrap `model-factory.ts`, assembled by `create-app.ts`; main sessions and sub-runtime are reused at the plant. Title sidecar uses `createRuntimeModel`; Wiki and connectiontest through session facade → workspace runtime → same factory. Uncovered production lines for business side separate replacements; the call party is still responsible for the explicitly injected Model Adapter.
- Title: True `AgentRuntime.maybeStartSessionTitleGenerationFromExternalInput` → sidecar → Model → Real SDK → Inject fetch Capture, assert the original title Prompt, title rewriting, version, other type, Session/Trace Header; not just repeating a section of the title Prompt.
- Version attributed: Desktop `desktopRuntimeEnv.ts` Injected version, SSH `remote/connect.ts` Transmit version, protolentry point display electron, independent CLI with original source detection. The testconfirmclientenvironmentversion is prioritized over the Worker version; the operating system information still shows the actual execution of the machine, consistent with the main.
- Architecture: Infrastructure configuration across the original Bootstrap → Adapter border. The module is legacy/unmanaged `pixcode-cli`, with no new module, state owner, cache, notification or protocol; no impact on continuous/replayable event order and restoresemantics.
- The following are not included: real account, user configuration, database, model selection, request authentication, security validation and downgrade policy. The `X-Device-Mid` has not been injected.

### Verify the evidence

| Scope                                                            | result                                                                                         | locallog                                                                                                |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Bootstrap wire, source installation, registry, runtime headers   | 6 file 39 item is approved; with the final request test for the new 20 item                    | `/tmp/todo135-bootstrap-tests.log`                                                                      |
| Adapter Header, authentication and binding, model request        | 5 file 55 item is approved; with new 2 item merge/bindingtest                                  | `/tmp/todo135-adapters-tests.log`                                                                       |
| Both manual coding plan security validation and endpoint routing | 2 file 47 item is passed                                                                       | `/tmp/todo135-signing-tests.log`                                                                        |
| Desktop environment, remote boot command, OpenRouter matching    | 3 file 43 was passed, and the macOS exclusive case for 4 was leaked to Linux.                  | `/tmp/todo135-source-tests.log`                                                                         |
| Root type, bootstrap type, adapter build                         | The                                                                                            | `/tmp/todo135-typecheck.log`, `/tmp/todo135-bootstrap-typecheck.log`, `/tmp/todo135-adapters-build.log` |
| new/ modified test independent strict type check                 | Passing through, using NodeNext / ES 2023 / strict                                             | `/tmp/todo135-test-types.log`, `/tmp/todo135-adapter-test-types.log`                                    |
| Root lint, CLI, file lint, architecture changes                  | Root 0 errors / 42 Both have warnings; CLI 7 file 0 warnings/errors; architecture 0 violations | `/tmp/todo135-lint.log`, `/tmp/todo135-cli-lint.log`, `/tmp/todo135-architecture.log`                   |

Root lint default excludes CLI, so the max-lines and test exception rule are kept with temporary configuration, and the actual check on CLI changes the file; no warehouse lint configuration changes. Bootstrap test uses the Adapter package export, first build the Adapter, and avoid verifying the old dist as the current code.

The pre-written wire test confirmed the absence of the PixCode version and OpenRouter Header on the old implementation; then refined the account authentication fixture and stream response, and completed the regression. Security validationtest uses different false Key isolation process level open caches, without resetting the production of caches or access real services. The first bindingtest directly changed the Registry freeze configuration correctly rejected, and has been adjusted to create new configuration rebinding, without loosening the freeze protection.

The test is limited to: no real electron, mobile shared-host, SSH workspacemodelrequest or Windows/macOS full-machine veriy. Environmental transmission cases and the SDK request for injecting network transmission prove the code link, not replace these virtual proofs.

This section does not allow for the configuration of real user data or automatic push; to be implemented with record submit in the currentwork branch.
