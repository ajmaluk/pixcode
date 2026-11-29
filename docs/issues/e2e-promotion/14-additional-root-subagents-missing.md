# Subagent of the attached directory did not enter the model request

Status: needs-triage

2026-10-17 Batch E2E Recording during transfer. The business logic has not been changed and the same name test data has not been changed to a different name to avoid the scope problem.

- Specifications:[Virtual project 4.3](../../superpowers/specs/2026-09-09-virtual-project-design.md#43-Interface with -cli-b14-incremental) Skills, Subagents, which specifically require additional directories, are loaded; Subagent Pass qualifiedName Together.
- Return:[VP16](../../../packages/desktop/test/e2e/conversation-session/projects/manual-review/pending/conversation-session-virtual-project-cold-roots.test.ts). The item contains Home Directory A and Additional Directory B, each with the same name review ant and different description tags.
- Operation evidence:`packages/desktop/.e2e-artifacts/pending-promotion-repair-closeout-final-1-6-20261016-02001f1247/network-capture/upstream-provider.json`. The first real model request correctly contains additional directories B, Skill A/B, as well as the home directory AGENTS Marking; Subagent only A, missing B.
- Static Thread:[Host Subagent Cache](../../../packages/services/src/subagents/subagentRuntimeConfig.ts) Press workspace cwd to prepare project scope; `readRuntimeConfig` . The working area parameter does not contain an additional directory. Need to check Host Configuration Snapshots with CLI Adds the group boundaries found in the directory.
- This stop at the creation stage, the example of running B and the next steps of cold reconstruction to C have not yet been validated and cannot be counted as passed.

Acceptance and acceptance: True request includes A/B the Sub-Commission; Runs the example after changing the project directory and recreates it for use A/C, the work directory and configuration chain is still only A.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-916-pending-20261019/VP16-network.json` The first model request contains again Skill A/B and Subagent A, missing `E2E_VP16_SUBAGENT_B`. The creation phase failed, and the following examples of operations were kept and the cold-reconstruction switch directory was not implemented.
