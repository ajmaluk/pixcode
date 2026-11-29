# skill-live-catalog

See `docs/skills-live-catalog.md` for full specifications.

Intent: Open sessions follow skill directory changes, model-visible lists are only appended, and prompt prefixes remain byte stable.

Invariants:

- The only fact is the process-level directory snapshot; the list announcement, Skill tool, and session reference directories read the same copy, and no IO is performed within the step.
- Announced collections are only played back from the `skillsListingDelta` of the valid history; old records without it are not counted, and the complete list will be made up after the upgrade.
- Additional announcements will be made for new or changed lines, and no notification will be given for deletion; the sent list will not be rewritten (nor will it be rewritten by cold recovery or rewind).
- The announcement is persisted first, and then submitted to the history after success; `skillsListingDelta` is a loose field, and no top-level source is added.
- When the skill tool misses, it flushes once and re-judges without waiting.
