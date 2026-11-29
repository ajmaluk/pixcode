# Daily E2E Author Statistics Lark Reporting

## Goal and Basis

This feature writes desktop E2E author attribution statistics to a Lark Bitable every day for the team to view daily snapshots and trends. The statistics source is fixed as:

```bash
node .agents/skills/e2e-author-stats/scripts/count-e2e-authors.mjs --json
```

The default scope is `all`: tracked `packages/desktop/test/e2e/**/*.test.ts`, including `conversation-session/manual-review/pending`. Each `it(...)` / `test(...)` declaration counts as one, including `.skip`; the author is the Git author who first added the containing spec file, not the author who last modified that case.

It can be changed through `E2E_AUTHOR_STATS_SCOPE=formal` to count only formal desktop E2E. Statistics must execute in a workspace with complete Git history; shallow clones break first-add author attribution.

## Lark Table Structure

By default, the script creates or reuses the `E2E Author Statistics` data table in the Base pointed to by `LARK_E2E_BITABLE_TOKEN`. Fields are:

| Field                    | Type   | Meaning                                                     |
| ------------------------ | ------ | ----------------------------------------------------------- |
| Statistics key           | Text   | `statistics date/scope/author`, used for idempotent updates |
| Statistics date          | Text   | `Asia/Shanghai` date                                        |
| Scope                    | Text   | `all` or `formal`                                           |
| Author                   | Text   | Git author name                                             |
| Case count               | Number | Number of cases corresponding to the author                 |
| Total cases              | Number | Total case count in the current scope                       |
| Runnable cases           | Number | Non-skipped case count                                      |
| Skipped cases            | Number | Skipped case count                                          |
| Spec file count          | Number | Number of spec files participating in statistics            |
| Commit SHA               | Text   | Git commit used for statistics                              |
| Author attribution basis | Text   | Attribution explanation returned by the statistics script   |

Each author occupies one row per day. Running again with the same `statistics date + scope + author` updates the existing row and does not produce duplicate snapshots.

## Configuration and Execution

The script is `scripts/ci/push-e2e-author-stats-to-bitable.mjs` and requires the following environment variables:

```text
LARK_E2E_APP_ID
LARK_E2E_APP_SECRET
LARK_E2E_BITABLE_TOKEN
```

`LARK_E2E_AUTHOR_STATS_TABLE_ID` is optional; when omitted, it searches by table name and creates the table if it does not exist. Do not reuse `LARK_E2E_TABLE_ID`: it belongs to the run-result metrics table, not the author statistics table.

The Lark app must have document management permission for the target Base and enable Bitable read, write, table-creation, and field-creation permissions. Secrets can be placed only in the system keychain or CI Secret; committing them to the repository, documents, or automated task prompts is prohibited.

Local verification does not write to Lark:

```bash
E2E_AUTHOR_STATS_DRY_RUN=1 node scripts/ci/push-e2e-author-stats-to-bitable.mjs
```

Formal runs automatically create the table, fill missing fields, and batch create or update that day's author rows.

## Local Scheduled Task

The local Agent scheduled task reads the above three variables from macOS Keychain, then executes the reporting script. The task itself contains no secrets; the daily task should only execute reporting and not modify code or create commits. By default it uses a morning execution time every day in `Asia/Shanghai`; changing frequency or disabling the task should be done through the scheduled-task management UI of the Agent in use.

If the task fails, first check: whether the Lark app has been added as a Base document app, whether app permissions have been published, whether Keychain entries exist, and whether the runtime environment can resolve `open.feishu.cn`.
