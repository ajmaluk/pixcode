# React Hooks Reliance Check

## Targets and borders

Enable in existing Oxlint `react/exhaustive-deps` and `react/rules-of-hooks`. The former examines the omission of reliance, overdependence and partial instability references; The latter check the Hook call position and order. No second set of Linter is installed, and no automatic changes to the business code dependencies are made.

Configure Continue Roots `.oxlintrc.json`. Enables the React plugins and these two rules in override to keep the original unicorn, typescript, oxc plugins; Do not introduce other React default rules at the same time. Existing ignorePatterns The boundary between the separate lint entrance and the closed config remains unchanged. Root Configure Excluded Component Directory with CLI React source code needs to be visible in a specific scan; Embedded configuration is still independent of the package and cannot be described as a full-pool result by root-int Hooks diagnosis.

## Access Policy

- `react/exhaustive-deps` Set first as `warn`, stock diagnostics are reviewed and repaired.
- `react/rules-of-hooks` Default `error`;2026-11-04 Accurate registration of seven documents found in the first scan `warn` The diagnosis is still visible. This exception covers the same rules in these documents and is not a baseline for freezing by line or by number. Document-by-document clean-up and deletion of exceptions without relaxing other rules or adding additional documents.
- `pnpm lint` (b) Automatically carry out these checks; CI/pre-push Follow the same entrance.
- Do Not Use `lint:fix` Batch fixes Hooks. The addition of a new reliance on the possibility to re-subscribe or expand the rendering range, and the removal of a reliance on the possibility of removing the invalid condition of the business must be judged in conjunction with the owner, caller, and running time scenario.

## Interpretation of the diagnosis

The number of diagnoses does not equal the number of bugs or the number of Hooks. The same dependent array produces multiple diagnostics. Especially if the whole object is passed on to helper, or through. `props.callback()` When calling a member function, the checker may report both missing objects and members relying on redundancy. The input boundary of the helper and the caller syntax should be checked first, and all members cannot be replaced directly with the whole object.

```text
Closure reads value → Checks whether dependencies are covered → Manually reviews identity and invalidation semantics → Verifies update scope at runtime
```

`[props]` Even through inspections, reliance cannot be proved to be sufficiently narrow. Document previews the change in the correction to a scene that is not attached to the sidebar and still requires component submission log validation, and static rules do not replace React rendering returns.

## Receiving and Inspection

Project return: `node --test scripts/test/react-hooks-lint.test.mjs scripts/test/source-size-policy.test.mjs`. The return is included in the existing one. `test:architecture` The entrance. Verification of missing/over-reliance visible, illegal Hook call-out of common files, accurate inventory documents still alerting, package running succession configuration, and no loss of pre-existing plug-in rules. The correct accuracy and integrity of the object depend on both maintaining the original semantic of the rule and not packaging static checks into performance proof.

Special scan uses a stand-alone temporary configuration, only two Hooks rules are enabled. Oxlint 1.60.0 `--no-ignore` You won't clear the configuration. `ignorePatterns`, adding this parameter only to the root configuration will still miss the ignored source code. A visible list of source directories without a full directory scan for generating files, relying on directories and grammar tests:

```sh
audit_dir=$(mktemp -d)
cat > "$audit_dir/hooks.json" <<'JSON'
{
  "plugins": ["react"],
  "categories": { "correctness": "off" },
  "rules": {
    "react/exhaustive-deps": "warn",
    "react/rules-of-hooks": "warn"
  }
}
JSON
pnpm exec oxlint -c "$audit_dir/hooks.json" \
  --no-ignore --disable-nested-config --format json \
  packages/ui/src packages/desktop/src packages/web/src packages/web-share/src \
  packages/stream-animate/src packages/e2e-report/src apps/dev-docs/src \
  apps/pixcode-cli/packages/tui/src apps/pixcode-cli/packages/debug/src \
  apps/pixcode-cli/packages/office-runtime/ui \
  apps/pixcode-cli/packages/pixcode-site-plugin/src/ui > "$audit_dir/result.json"
```

Keep original JSON; Summary by rule, category, document and line number. (a) Distinguished counts of missing, redundant, unstable references, complex expressions, cleanup ref and call order issues; The findings of the manual review are presented separately, and items may not be marked as repaired without certification.

## First round of scanned records

2026-11-04, based on `01100ad2c9`, Oxlint 1.60.0. The specific scan above covers 2,662 files under the source directory and found 446 deps diagnostics in 141 files, and 18 Hook call rules diagnostics. Root Hooks Check Not Overwrite CLI React source code and base component catalogues, but containing supporting scripts and tests, were diagnosed with 425 deps, 20 call rules. Compared with the same scope before and after commission, the original non-Hooks diagnosis did not add or decrease.

| deps Category                                       | Number of diagnoses |
| --------------------------------------------------- | ------------------: |
| Lack of dependency                                  |                 174 |
| Extra dependency                                    |                 218 |
| Every reference changes                             |                  24 |
| cleanup Read Variables ref.current                  |                  21 |
| Dependence on arrays containing complex expressions |                   9 |

Priority review of source location and boundary:

- `ToolCallBlocks.tsx` It's... `childToolList` Read `onOpenWorkflowRun`, `disableSummaryContentAnimation`,`animateDiffCountOnMount`, but deps are not included in these three inputs.
- `plugin-ui/adapters/usePluginUiSidePaneModel.tsx` It's... `feedScope` Read `tab.remoteSessionId`, deps does not cover the field; It is necessary to validate the scene of change within the life cycle of the same component.
- `hooks/useAppPanels.ts` It's... `handleOpenBrowserUrl` Unread `workspaceAbsPath`, but include it in deps; Two closed callbacks have been kept unused. `currentSidePaneScope`,`setIsSidePaneCollapsed`.
- `v4/WorkflowNotificationToolRow.tsx` Yes. `onOpenRun` Every time you exist, render reconstruction JSX Value `openRunLink` It's the one that makes you depend on it. `renderContent` Call back every update.
- `v4/SessionPane.tsx` It's... `composerDraftGeneration` (a) is a signal of failure to read external drafts; Although marked as redundant, it cannot be deleted directly. `app-shell/SidePaneTabOverview.tsx` It's... `currentTime` It is also necessary to retain a rewording of semantics relative to time.
- `SidePaneTabOverview`,`useGitAutoRefresh` The composition of the object and the member is checked first for the helper boundary, and is not mechanically dependent on the object as a whole.
- `resume-workflow-run.tsx` and `project-sidebar/grouped/task-row.tsx` Early return before partially Hook, with 3 and 8 calls rules for diagnosis; The running-time risk depends on whether the branch is rotated in the example of the same component.

The current round is limited to inspection and registration issues, business dependence is not modified and static diagnostics are not identified as re-emerging products.
