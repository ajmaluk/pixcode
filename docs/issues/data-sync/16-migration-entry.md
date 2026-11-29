# 16: Migration entry to DataSync Page

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** The operating line at the top of the data sync page has only one "relocation" button, which clicks directly into the first step of the migration wizard "session" to import the machine from other AI tools. Sets a separate Onboarding entry at the bottom of the sidebar to be deleted. Removes the welcome page of the migration wizard. The migration entry is directly into the wizard's first step "sessions": the Data Synchronization page 's "traverse" button, and the opening after the transportable content is automatically detected at the first start. The button at the bottom left of the first step is "Close" and click off the bullet window. The "open guide" on the "general" page remains unchanged, but it still opens the career guide. The career guidance process, which was initiated for the first time, remains unchanged.

**Blocked by:** [04: Tracer: Data Synchronization Pages and Skills Transfer](04-data-sync-page-skill-push.md)

## Acceptance criteria

- [x] (b) The right alignment of the top line of the data sync page, with only the Migration button; "Export Local / Import Local" does not appear.
- [x] "Relocation" opens the migration wizard and goes directly to the "session" steps.
- [x] Deletes the Onboarding entrance and its user behaviour spot call that sets the sidebar.
- [x] The "open guide" and description of the "general" page remain unchanged and open up professional guidance.
- [x] When you start automatically detecting the transportable content for the first time, open the "session" step of the migration wizard without the welcome page.
- [x] Delete the welcome page and its dedicated visual components and case files; The guided missile window no longer has two viewers, and the conditions for each step to be activated are no longer dependent on the view state.
- [x] The first step of the wizard's "cancellation" of the bullet window is to close the window. The behaviour of the other step is the same as the "up step / next step / start moving / finish"
- [x] The career guidance process, which was initiated for the first time, remains unchanged.
- [x] Delete the Chinese-English script keys that are no longer in use; The English version of the new text is complete.
- [x] (a) Tests and code changes; If relevant specifications are available onboarding, they are updated simultaneously.

## Verification

- Single measure: the sidebar does not appear again at the Onboarding entrance; The "relocation" button and the initial automatic detection are both in the "session" step. The first step was to "cancellate" the bullet windows. The Open Guide on the Universal page still opens up career guidance.
- Seam 3: Set up the synchronous migration of data and assert the first step to the wizard; The government has also taken steps to close the bullet windows after the "cancellation" of the point.
