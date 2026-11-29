# Staging cc580ba72a mergerecord

## Baseline and scope

- The company is a subsidiary of `cf6777b82d`, a branch of `provider-schema-refinement-20260910`, and workspace is clean.
- The fetch staging is fixed: `cc580ba72a`, with 17 as an upstream submission, 9 as a non-merge submit, and the increment involves the individual file 49.
- Normal `merge --no-ff` keeps both submissions, does not complete our/their files, does not automatically push; does not execute the Todo 105 developmental 113.

## Functional decision-making and conflict

| Upstream sources                         | Behavior and treatment                                                                                                                                                                                                                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `758fc8568c`, `da708b7d4a`, `8108d4e4db` | Account not maintained for reasons of classification, shared, strict schema, two personal plans missing Key retry. The reason for this is because the operating system, Host is the owner; the UI uses public results, does not re-query rights, and does not invalidate Key as OAuth. |
| `2e26360bc9`                             | Keep the existing pixcode JWT embedded in the account provider, and do not change the login/authentication system.                                                                                                                                                                     |
| `0fedd3c4a2`                             | Keeping the same service as the Adapter is compatible with Coding Plan history playback; only affecting the local thinking of the request projection, not mapping currentselection, not changing history identity.                                                                     |
| `0aa4cc61ae`                             | Keeping the PDF port transmission of Runtime; not restoring the old model connection interface.                                                                                                                                                                                        |
| `f5a802f929`                             | Keep the default value of the share component and the feedback reference stabilization, and the Session attribution remains the same.                                                                                                                                                  |
| `7ef23cfad3`, `12cddd0f87`               | Keep pre-push, do not force mise to modify with the flybook notification service, veriy is still out of the original gateway; do not send actual notifications, do not adjust external CI credentials.                                                                                 |

The apparent conflict is only in `steps/steps.md`: keep the new record for both sides. Upstream Todo 105 with this branch model simplifies the Todo 105 weighting, changing upstream accountstaterecord to Todo 114, updatereference; history T 105 case and proof path unchanged.

Invisible crossover: Upstream `runtime-reasoning-provider-replay.test.ts` calls Todo 109 The deleted `migrateLegacyModelSelection`, the first time that a single case of 16 reported TypeError. According to this branch, the official migration ruling modified test: the temporary airbase is planting the old format, cold re-enacting 0020; assertmigration retains all the old members and reasoning parts, and the following two rounds of requests do not change the history line after migration. No restore of the old running interface, no loosening of the content asserting.

## Verify and review

- The app/shared configuration/account/notification/database: 11 file, 361 test passed.
- Share components: 4 file, 48 test passed.
- CLI Adapter/Runtime/PDF/session migration/rollread: The 6 file, 101 test was passed after the above test was corrected.
- The 21 file, 510 test, and the `pnpm typecheck` root, Agent adapters/core were passed by `tsc --noEmit`.
- `pnpm lint`: 0 error / 41 warning; architecture check 0 violation / 0 baseline / 0 new; modified test format check with diff blank check passed.
- The upstream new behavior is group-by-group retained; the boundaries of this branch migration, history default protection, normal read no longer replenish migration, request local compatible, Account fact sync, etc. have not been restored. The design documentation of the automatic merge retains the terms of both parties.
- Reviewing architecture-governance and React best-practices; current modules are unmanaged, without new owner or new cross-layer IO.
- This time, it does not run Pro, full Electron, real phone/SSH or official model network validation; it does not count it in the 510 bar, nor does it claim full end-to-end regression approval.

## Delivery

Form a binary merge submit, staging all submit to the current branch; only additional modification of mergetest links and document number/record. It's not pushing remote, it's not changing real user data.
