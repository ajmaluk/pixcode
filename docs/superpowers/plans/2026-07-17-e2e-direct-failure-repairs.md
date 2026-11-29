# 11 Implementation Plans for Direct Fixes to E2E Failures

> Based on: `docs/superpowers/specs/2026-07-17-e2e-direct-failure-repairs-design.md`

1. Add a failure test to the WDIO Coding Plan mock spec gate, and add the two official specs of Turbo recovery/switch.
2. Add Anthropic `/messages` contract test for restart/settings DeepSeek fixture, update I25/I29 corresponding to main response and necessary header response, and run fixture check.
3. Add stable `data-permission-option-kind` unit testing and implementation for permission option, update E2E helper and refresh case behavior assertions.
4. Use runtime toast evidence to confirm that queue admission is normal, and correct assertions that only match English to cover Chinese and English workspace locales.
5. Supplement the pure function test for the prepend DOM anchor point difference, capture the anchor point before loadOlder is triggered, and give priority to correcting the anchor point in prepend layout effect.
6. Run affected unit tests, E2E fixture check, `pnpm typecheck`, `pnpm lint`; check the diff and submit Conventional Commit.
