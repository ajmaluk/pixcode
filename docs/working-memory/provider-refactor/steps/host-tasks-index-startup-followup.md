# Host tasks-index Initial observability

> The latest range: merged into [Todo 145: Get into the pre-unified preparationdatabase of PixCode](./todo-145-global-database-startup-loading.md), no longer being extended separately. The following is the previous round's scope record; Repo construction and actual open/migration timing must be re-verified according to new TODO.

state: Designed separately; not included in Todo 144's session library hotfix.

2026-09-14 users discuss the scale change and confirm the session library's scope. Host part Repo syncopen or migration tasks-index.sqlite before the service release, when session library state service is not available. The state provider, database execution threads, the order of access to the dependent service, the back-end scheduler/bot startup and the failureeretry boundaries must be designed first and implemented.

- [ ] The first step is to identify the startup and migration times of AutomationRepo, OffPeakTaskRepo, TaskIndexRepo.
- [ ] Deciding on a migration worker or delay service initialization scheme; Main maintaining the scheduling/transmission duties.
- [ ] SQLite maintains the only migration coordinator in the same physical database, avoiding the addition of a host migration lock.
- [ ] The pre-release phase is observed; businesses that rely on Repo can only open after transactions are submitted.
- [ ] Verify multiple windows, remote host, mobile shared-host, crash/reconnect and failurerestore.

The session library and taskdex are different files, and the respective locks and completed states cannot be confused.
