# Continue searching when running closed after archiving and deleting initial tasks

Status: needs-triage

2026-10-19. Formally replay the following time series and the business code has not yet been modified.

- On site: `pending-promotion-formal-isolated-176-20261019`,`pending-promotion-formal-default-176-20261019`, for example `conversation-session-deleted-task-restart.test.ts`.
- Original E2E Mistakes the answer in the user 's prompt that anasistant is complete, archives ahead of time and permanently deletes; This is a test barrier error. It's changed to observation of the "assistant text".
- The error also exposed the anomaly of running. In the isolation wheel, `turn.started` Yes. `08:35:47.120`,`dynamic_workflow.service.closed` Yes. `.260`; After `08:35:48.036` It still appears. `model.request.started`,`.141` Finish and try to generate the title, report `ApiProviderModelRuntime must first start() Create again Model`.
- The default wheel also has this error, the time is `08:36:17.113`. Both times are earlier than the application restart or after cleanup, and cannot be classified as log noise after testing.
- To be checked: whether closed sessions have omitted queries that are still in the pre-release stage and whether the stept header closes the shared life cycle with runtime. Insufficient evidence available to assert specific omissions.
- TSL20 (a) Only verify the cold-started isolation after the removal of the task has been completed, and the amendment of the front barrier does not mean that the contest has been repaired; Another business return should be made for the operational deletion.

```mermaid
sequenceDiagram
    participant UI as task UI
    participant Q as initial query
    participant R as Runtime
    UI->>Q: Send first message
    UI->>R: Archive and permanently delete
    R-->>R: Close service
    Q->>R: Subsequent model request is completed and the title is generated
    R-->>Q: Runtime not started yet error
```

Log in the run id above `runtime-logs/0-0/agent/`; Amended E2E There is still a need for a two-round formal replay.
