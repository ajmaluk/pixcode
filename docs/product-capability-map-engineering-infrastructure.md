# Product Capability Map: Engineering Infrastructure Extension

## Feature Summary

| Field            | Value                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | List CI/CD, release, E2E automation, and quality data work separately outside the three-layer product runtime                             |
| Capability       | Engineering Infrastructure                                                                                                                |
| Change layer     | presentation                                                                                                                              |
| Operating mode   | planning                                                                                                                                  |
| Primary seeds    | `.gitlab/ci/*.yml`, `packages/desktop/scripts`, `packages/desktop/test/e2e`, `packages/distillation`, `packages/e2e-report`, `scripts/ci` |
| Out of scope     | Modifying real CI, release, E2E, or product runtime behavior                                                                              |

## UI Surface Matrix

| User scenario                                            | UI entry                      | Shared implementation                                | Display/draft owner                      | Default/inherit source    | Validation/gating                          | Commit action                  | Authority/persistence           | Mode boundary                              | Must remain isolated from                              |
| -------------------------------------------------------- | ----------------------------- | ---------------------------------------------------- | ---------------------------------------- | ------------------------- | ------------------------------------------ | ------------------------------ | ------------------------------- | ------------------------------------------ | ------------------------------------------------------ |
| Browsing capability ownership and maintenance complexity | Developer Docs capability map | React Flow, ELK, capability graph authoritative data | Page-local filtering and selection state | `productCapabilityMap.ts` | Data reference and layout regression tests | Read-only node/group selection | Static audit data in repository | Same read-only graph on Desktop/Web/Mobile | Real state of product runtime, CI, and release systems |

## Shared And Divergent Behavior

| Concern              | Shared across surfaces                                               | Deliberately different                                                     | Why it matters for this change                                        |
| -------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| UI/component         | Four top-level areas reuse the same group, node, and edge components | First three layers arranged horizontally; engineering infrastructure below | Spatial position directly expresses "not a 4th product process layer" |
| Option source        | Same capability relationship data                                    | Infrastructure nodes use engineering source and pipeline facts             | Avoids miswriting test/release work as online features                |
| Commit effect        | None                                                                 | None                                                                       | This change only modifies documentation visualization                 |
| Persistence/recovery | No runtime persistence                                               | Capability graph data maintained with Git versions                         | Does not connect to task, session, telemetry, or CI backends          |

## Feature Relationships

| Rank           | From                          | Semantic edge                 | To                                      | Condition                                         | Why inspect it                                                           | Evidence                                                                                           |
| -------------- | ----------------------------- | ----------------------------- | --------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| must-inspect   | Build and release engineering | produces update artifacts for | Host client update lifecycle            | Delivered only via installers and update feed     | Existing Host "Update and Release" mixed R&D release with client updater | `.gitlab/ci/30-build.yml`, `.gitlab/ci/50-release.yml`, `packages/desktop/src/main/autoUpdater.ts` |
| must-inspect   | Test automation platform      | publishes results to          | Quality data and engineering governance | Generates summary, coverage, video after E2E ends | Reporting and execution platforms are two maintenance boundaries         | `packages/desktop/test/e2e/reporting`, `packages/e2e-report`                                       |
| should-inspect | CI pipeline                   | schedules                     | Build, test, and static gates           | GitLab pipeline                                   | Confirm CI is orchestrator, not owner of all capabilities                | `.gitlab/ci/20-test.yml`, `.gitlab/ci/30-build.yml`                                                |
| invariant-only | Engineering quality data      | must remain isolated from     | Product observability                   | All environments                                  | Test pass rates, coverage, and durations are not user behavior data      | `docs/testing/desktop-e2e-reporting.md`, `docs/monitoring/performance-telemetry-catalog.md`        |
| evidence-only  | E2E case                      | verifies                      | Corresponding product capability        | Only as verification evidence                     | Test reachability does not constitute product runtime dependency         | `docs/feature-impact-discovery.md`                                                                 |

## State Owners And Commit Sinks

| State/fact        | Draft/display owner     | Authoritative owner                | Commit command/service              | Persistence/cache                                     | Evidence                                                 |
| ----------------- | ----------------------- | ---------------------------------- | ----------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| Pipeline DAG      | GitLab UI               | `.gitlab/ci/*.yml`                 | GitLab Runner                       | CI pipeline/job/artifact                              | `.gitlab-ci.yml`                                         |
| Release artifacts | CI job                  | Build and release pipeline         | build/sign/upload/publish scripts   | GitLab artifact, OSS/CDN, update feed                 | `.gitlab/ci/30-build.yml`, `.gitlab/ci/50-release.yml`   |
| E2E execution     | WDIO/CLI runner         | test harness + fixture contract    | WDIO, Docker, capture/replay runner | `.e2e-artifacts`, fixture/capture                     | `packages/desktop/wdio.conf.ts`, `packages/distillation` |
| Quality summary   | report generator/viewer | E2E summary and coverage artifacts | reporter/upload scripts             | summary JSON/Markdown, video, Bitable/report platform | `packages/e2e-report`, `scripts/ci/push-e2e-*.mjs`       |

## Must-Preserve Invariants

| Invariant                                                               | Surfaces/modes    | Proof needed                                                                                 | Evidence                                 |
| ----------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Engineering infrastructure does not become a product runtime dependency | Renderer/Host/CLI | Graph draws only build, verification, measurement, delivery relationships                    | Capability graph edge audit              |
| Client updater and R&D release pipeline belong to different nodes       | Desktop + CI      | Host node retains only check/download/install; infrastructure owns packaging/signing/release | Node copy and edges                      |
| Product feature E2E cases are not double-counted in test platform LOC   | All test domains  | Count only shared harness/runner/reporter                                                    | Code volume audit methodology            |
| Engineering quality data does not enter product telemetry/App Usage     | CI + runtime      | Explicitly expressed via isolation relationship edges                                        | Quality data node and observability node |

## Codegraph Evidence

The current capability graph worktree has no codegraph index established, so frozen indexes were not repeatedly called; this round uses precise files and text seeds per skill constraints to verify unindexed configs, scripts, and docs.

| Seed                            | Query                    | Direct callers / key path                                                                 | Depth | Interpretation                                                      |
| ------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------- |
| `.gitlab/ci/00-workflow.yml`    | `rg` stage/rule          | test -> build -> notify -> approve -> validate -> upload -> preload -> publish -> promote | 2     | Release is an asynchronous CI DAG, not a Host process capability    |
| `packages/desktop/wdio.conf.ts` | `rg` E2E helper/reporter | Electron service, fixture, capture/replay, summary                                        | 2     | Desktop E2E has an independent shared platform                      |
| `packages/e2e-report`           | file inventory           | node reporter -> viewer -> CI upload                                                      | 2     | Quality data has independent generation, display, and upload chains |

## Graph Drift Candidates

| Candidate                  | Live-code evidence                                                           | Missing/stale graph relation                                            | Proposed follow-up                                                                              |
| -------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Engineering Infrastructure | `.gitlab/ci`, E2E harness, report package are all stable boundaries          | Feature semantic graph previously had only product runtime capabilities | Add build/release, test automation, quality governance capabilities and isolation relationships |
| Client Update Lifecycle    | `autoUpdater.ts` and CI release scripts have different authoritative sources | Original capability graph "Update & Release" mixed two owners           | Narrow Host node and connect via release artifact edges                                         |

## Graph Delta

| Status    | Node/edge                                                         | Semantic reason                                                                              | Evidence                          | Action                        |
| --------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------- |
| confirmed | `capability.engineering-infrastructure`                           | User confirmed an independent infrastructure area is needed outside the three runtime blocks | User decision + repository facts  | Update feature semantic graph |
| confirmed | build/release, test automation, quality intelligence              | Three work types have different authoritative sources and deliverables                       | CI, WDIO/distillation, E2E report | Update feature semantic graph |
| confirmed | quality intelligence must remain separate from data observability | Engineering quality and product behavior data differ in purpose, objects, and channels       | Current monitoring and E2E docs   | Add isolation edge            |

## Unresolved Questions

None. This round does not reassign owners of specific product E2E cases, nor modify real pipeline behavior.

## Boundary Decisions

| Boundary         | Decision                                              | Includes                                                             | Excludes / prunes                             | Source                               |
| ---------------- | ----------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------ |
| Top-level layout | Engineering infrastructure as bottom independent area | Three infrastructure capability groups                               | Fourth product runtime process layer          | User                                 |
| Update boundary  | CI release separated from Host updater                | Artifact production/release; client consumption/installation         | One node owning both state types              | User + code                          |
| LOC              | Count primarily-responsible engineering source        | CI configs, scripts, shared harness/reporter                         | Product feature cases, fixtures, docs         | Current capability graph methodology |
| Relationships    | Draw only semantic relationships                      | Scheduling, verification, quality data, artifact delivery, isolation | Ordinary test imports and static reachability | Feature impact specification         |

## Accepted Cases

| Case ID      | Setup                                        | Action          | Assertions                                                       | Evidence layers | E2E status |
| ------------ | -------------------------------------------- | --------------- | ---------------------------------------------------------------- | --------------- | ---------- |
| INFRA-MAP-01 | Load complete capability graph               | Fit global view | First three layers horizontal, engineering infrastructure below  | DOM + layout    | automated  |
| INFRA-MAP-02 | Select infrastructure group                  | View details    | Shows engineering LOC, cross-group indegree/outdegree, and nodes | DOM             | automated  |
| INFRA-MAP-03 | Desktop and mobile widths, light/dark themes | Browse and zoom | No horizontal page overflow, nodes and details readable          | screenshot      | manual     |

## Planning Handoff

| Item             | Destination                                     | Status   |
| ---------------- | ----------------------------------------------- | -------- |
| Spec update      | `docs/product-capability-map.md`                | complete |
| Case catalog     | Accepted Cases in this document                 | complete |
| Coverage matrix  | Accepted Cases in this document                 | complete |
| Decision backlog | None                                            | complete |
| E2E handoff      | dev-docs layout/data unit tests + browser smoke | ready    |
