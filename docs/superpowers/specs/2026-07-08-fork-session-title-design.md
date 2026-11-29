# Fork Session Title Design

## Background (historical issues)

User report fork `sess_0f8d6d7c-d682-49ec-b925-f91552c2fa73` Show " New Job " in the title of the list, but fork child should be shown as `Fork of <parent title>`. Run-time evidence shows that:

- `~/.pixcode/cli/db/db.sqlite` It's... `session.title` Already. `Fork of CheckpointRepeat target`,`title_source=generated`.
- `v4/conversation/frame` It's... `sessions-index` Downline delta with the same session always `title: ""`,`titleSource: "default"`.
- UI Press when you see an empty header `task.forkedFromTaskId ? taskList.forkedUntitled : taskList.untitled` Fallback, so show "New Job".

## Gene.

Fork Child's Endurance Title only wrote to session store, not into child's own v4 event/projection.v4 sessions-index .............. from `ConversationSnapshot.meta.title` I'm a natural, and... `ProductProjection` Only received. `SessionTitleUpdated` Events will be updated only `meta.title`. Fork child result `SessionResumed`, there is no duplicate of the long-lasting title fact.

Meanwhile, live `getSessionIndexMeta` Only return `createdAt` and `lastActivityAt`, not returned `parentSessionId` leading to fork relationship in live sessions-index It may also be lost in the summary.

```text
fork parent
  -> create child session in DB
       title = "Fork of <parent title>"
       parent_id = parent session
  -> create child runtime record
  -> child runtime resume
       before: SessionResumed only
       after : SessionTitleUpdated(generated) + SessionResumed
  -> child ProductProjection.meta.title
  -> sessions-index summary.title / parentSessionId
  -> UI task row/header
```

## Design

### Current naming rules (2026-11-12)

- CLI Fork is created with only regular replacement of the parent title: end `(number)` Add one, add it if you don't have one. `(2)`, do not insert spaces. For example: `Task → Task(2) → Task(3)`,`Task(9) → Task(10)`.
- Do not search the database to count or weight. The same father's job is repeated fork each with the same title; Brackets and non-numeric suffix in the body, old `Fork of ...` Also as a common parent heading only, does not migrate the inventory.
- `titleSource=generated`, the title of the subsidiary dialogue and the original title are the same.
- Receiving and Inspection: CLI Override suffix resolution and repeat fork; Yes, I do. `conversation-session-fork-cold-start-membership.test.ts` Overwrites the results of the first/continuous desktop fork, the cold recovery header and the repetition of the fork on the mobile phone. SSH/WSL and Windows/Linux No expansion of the cost of running a subset: the same name CLI Pure string path, no platform or delivery branch.

```text
Parent title → CLI regular generation child title → session store → sessions-index → ​​desktop/mobile phone
```

### Synchronise Title Fact

1. Synchronizes the persistent title in the runtime path to the current runtime event stage.
   - ♪ When ♪ `session.title` Non-empty time, append `SessionTitleUpdated`.
   - `source` Use Endurance `session.titleSource`;`first_input` The logic of integration is still mapd by v4 protocol `generated`.
   - The event has to be put by the current child runtime itself as an app to avoid the parent runtime event being misdirected to the parent publicsher.

2. Keep fork parent relationship in Bootstream live record.
   - `PixCodeProtocolSessionRecord` Add Optional `parentSessionId`.
   - `createRecord` From `params.parentSessionId` Initializes the field.
   - Fork record when created `parentSessionId: fork.parentSessionId`.
   - Resume from session store `parentID` Backfill.
   - V4 Bridge `getSessionIndexMeta` Passes through the field.

3. Test Overwrite Live sessions-index, instead of covering only DB.
   - Add new core return return: sustainable tild must `SessionResumed` Pre-supplier `SessionTitleUpdated`.
   - Extension v4 cold-resume Integration: fork child not present `roots: true` STONE SEED IN, LIVE sessions-index Summary still has to include `parentSessionId`.
   - Keeps the current core fork DB test.

## Non-target

- Do not modify the UI fallback file.
- Do not sink forkname logic to UI.
- Do not change the restoration of the border with web remote replayable; Both ends continue to consume the same v4 event/sessions-index Fact.
