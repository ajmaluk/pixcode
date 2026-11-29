# 01 — High-priority configuration layer as a whole to replace embedded fields of low-priority layer

Status: needs-triage

## phenomena

`mergeConfigs` Yes. `Object.assign(result, config)` , and then the nested field was expanded. `result.xxx` is the value of the layer, which is replaced by the whole layer, not by a key consolidation. Just... `plugins`,`hooks`, and skill real-time directories. `skillOverrides`,`commandOverrides` Saves the old value first.

Affected fields: `permission`,`network`,`storage`,`features`,`memory`,`modelStream`,`logging`,`toolConcurrency`,`modelAnomalyGuard`,`ui`,`skills`.`mcp` The outer layer has also been replaced. `mcp.servers` \_Other Organiser `resolveEffectiveMcpServers` Decision.

Examples (separation) HOME The probe, host. `mode: "yolo"`, the environment variable settings proxy and storage directory:

| User Configuration                                                | Now results.                                             |
| ----------------------------------------------------------------- | -------------------------------------------------------- |
| `permission.allowedTools`,`disallowedTools`,`autoApproveHighRisk` | All returned to default, invalid for user writing        |
| `network.caCertFile`                                              | It's set. `PIXCODE_HTTP_PROXY` It's been abandoned.      |
| `storage.sessionDbPath`                                           | It's set. `PIXCODE_STORAGE_DIR` Back to the default path |
| `network.httpProxy`                                               | It's set. `PIXCODE_HTTP_TIMEOUT` It's been abandoned.    |

Desktop New Session always transmits `mode`(`apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts` It's... `createWorkspacePixCodeApp` Called) `createConfigCliOverrides` ♪ Turn into ♪ `cliOverrides.permission`, so the first line affects all Disktop sessions.

## Evidence

- Code: `apps/pixcode-cli/packages/adapters/src/config/config-merger.ts` It's... `mergeConfigs`.
- The probe: The user configures to write the above fields, `createConfig` The tape. `cliOverrides.permission.mode` and `PIXCODE_HTTP_PROXY`,`PIXCODE_STORAGE_DIR`; to merge the three permission fields, `caCertFile`,`sessionDbPath` All effective.

## Impact

Key consolidation changes product behaviour, which requires a case-by-case decision:

- Permission: Written by the user `autoApproveHighRisk: true` Starting with the waiver list in the Disktop session is a relaxation of privileges; `disallowedTools` When effective, the corresponding tool will be rejected.
- Network: Invalid `caCertFile` The path is starting to be read, which may make all requests fail.
- Storage: user configured in beta, docker environments `sessionDbPath` Entry into force.
- The rest of the fields (%2)`ui`,`logging` ) Key merge is fixed, e.g. `--locale` No longer flush the theme.

## Direction of disposal (undetermined)

By field, you decide whether to merge the key or the top priority level as a whole. `apps/pixcode-cli/docs/design/v2/architecture.md` § 1.4, change again. `mergeConfigs` And retrogressive testing. `permission` Need product and safety to confirm host's transmission. `mode` , and if you want to keep the user permission list.

## Source

2026-11-11 skill found during the real-time catalogue review. (a) The release of baselines already exists and is not introduced by the branch; The branch's only been repaired. `skillOverrides`,`commandOverrides`.
