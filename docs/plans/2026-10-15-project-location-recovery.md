# Project Location Recovery Implementation Plan

**Goal:** Reconstructable location caches are partially self-rehabilitated and valid login is maintained; Do not extend the login expiration condition.

**Architecture:** ProjectAccessTokenClient owns pending/Intergenerational/location reconstruction; CredentialService owns restores the conditions in the lock of the shared file. OAuthService maintains its identity, following the existing business clearance.

**Tech Stack:** TypeScript, Vitest, Electron/WDIO Local HTTP Synthetic clamp.

## Order of implementation

1. Update `docs/oauth/jwt-401-auto-logout.md` and auth-config Case list.
2. Starts by sharing failed client branches, flying one-flying and storing multiple tests and running confirmation failed.
3. Delete the global logout; Achieve Host Private `recoverUnreadable` Cache port and shared client reconstruction at once.
4. Modifying sending Electron case, maintaining login after verifying automatic restoration with 503 and recording running time files/HTTP/UI Evidence.
5. Type of implementation, Lint, format, structure, impact testing; Review diff before organizing a submission to create status MR.

## Impact Brief(planning)

### Feature Summary

- Capability:`capability.provider-registry`; Level of change: human / recoordination / validation.
- Seeds: ProjectAccessTokenClient, createAccountProjectTokenClient, createCredentialService.
- Non-target: Change key driver, login protocol, whole account service model, platform 403 syntax or Standalone CLI Behavior.

### UI Surface Matrix

| scene / UI entrance                                  | Share realization/ show owner           | Verification and submission                                           | Authority / Droppoint               | Patterns and isolation                                    |
| ---------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------- |
| Set up the package connection / ModelProviderSection | Account Provider → ProviderSettingsView | Request period Token parsing, location abnormally reconstructed       | Host Token owner / credentials.json | Desktop, shared-host; Could not close temporary folder:%s |
| Sidebarhead / useRootOAuthEffects                    | OAuth cached session / Root user        | We'll re-enter after we have confirmation of our original rights.     | OAuthService / oauth:\*             | Keep identity, no new UI status                           |
| Usage and model requests                             | Account request auth / Token client     | Request to change the certificate before re-opening the model stream. | Host runtime / Memory Token         | (a) Individual/team naming spaces; Continue Remotely      |

### Shared And Divergent Behavior

All post-consumer caches share a reconstruction and file lock. Renderer does not read and write caches; No Port Restored Standalone CLI Keeps the original syntax. This time do not modify UI components, themes, scripts, mobile phones.

### Feature Relationships

- must-inspect:`capability.provider-registry` → `surface.provider-settings`, the availability and configuration of the package are independent.
- must-inspect: OAuth/Credential Account Token client, identity cannot be revoked in reverse by the derivative cache.
- should-inspect Personal/team usage, official MCP, request period, consumption of Host Project Token.
- invariant-only:`service.oauth`,`state.oauth-pending-callback`, the successful restoration does not change login or pending.

### State Owners And Commit Sinks

Position pending / Generation: Project AccessTokenClient; OAuth: OAuthService; Secret file changes: CreativeService and existing withFileLock; UI reads only existingProviderSettingsView without adding a timer or a second cache.

### Must-Preserve Invariants

Normal IO does not delete; Can not get folder:%s:%s The lock review is restored; Old tasks after clear do not resume; Restore failed retention of Oouth; Do not record Token, account ID or secret; Do not write short-term Token; Do not automatically replay the model request.

### Codegraph Evidence

No codegraph tools or indexes are currently available, using dep: refs Checks with RG for direct calls and expands two layers: node.ts → accountProjectTokenClient → ProjectAccessTokenClient; Individual/team runtime same client; CredentialService → withFileLock • Atomic file replacement; Root Oouth broadcasting links are used only as constant borders.

### Graph Drift Candidates / Graph Delta

Figure provider-registry Exact seeds for Token and CDs; Adds the confirmed seeds and cache restoration separations without variables, without new capabilities or UI surface. The rest of the static calls are used only as evidence.

### Unresolved Questions

Additional reconciliation: the new model matching rule for history resoning Map is omitted as a new model to complement the test exclusion list; The long-term old mission asserted that it was the first time it was moving a spec correction. Both are only tested and do not alter the model configuration or migration. The cause of the original user anomaly trigger remains undetermined; The partial recovery gap that has been restored is not blocked and the root cause is not claimed in MR.

### Accepted Cases / Planning Handoff

Accepted: Damaged cache automatically restored; 503 Maintain login; (a) The restoration is submitted first; (b) Multiple restorations of consolidation; There are no side effects of failure after clear. Cuts: The theme/language does not change the Host condition is restored, using the existing bilingual UI and non-rendering rules as no variable; Platform differences are matched by the original step file lock, current round macOS Electron, the other platforms and cell phones are unverified. Spec and case lists are two documents listed above; E2E Continue pending, do not do rectification or CI admission.

## Review of the scope of the amendment

Starting point `6546165b3e`; Only approved SG-01 Pre-diagnosis event, single measurement SG-02 Contract quote. Validation of the failure sequence of IO / follow-up queries in shared client testing, normal reading error not to report recovery, and fixing event and Host log tags; No new recovery result type or change recovery/entry behaviour. The two baseline tests were completed only by spec and the existing independent coverage path, with no change in the assertion. Run the orientation and impact tests, type, Lint, structure checks after completion and replay the already Electron resumes the use of the model check log and submits it for release pending submission for evaluation. The starting point for the evaluation of the map is 48 affected files / 466 impaced nodes; 53 testGaps Only candidates awaiting verification.
