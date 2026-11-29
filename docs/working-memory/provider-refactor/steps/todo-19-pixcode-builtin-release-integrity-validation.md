# 19 PixCode Built-in Release Full release banned

> State: Abandoned (no longer as an independent Todo)
>
> The date of the event is 2026-08-25
>
> Source: Design review of the Todo 18; current is not included in the first version of remotesync

> 2026-08-28 Status Added: Stage B has been followed by member replication of the real Built-in file, complete analysis of Model Config, accessmaterials filled with Registry installation and prohibited save API Key, and static/integrated proofs; this is not the same as the Todo. Release command, release responsibility, CI access, misrelease/rollback and client minimum access are still pending. This file is kept as a history discussion record and is no longer restored as a standalone execution item; future release access restrictions should be replaced with a new Todo as per the release process at the time. The real-time directory evidence tool for Models API is independent recording in [`todo-45-models-api-publisher-evidence-tool.md`](./todo-45-models-api-publisher-evidence-tool.md). `packages/provider-node/test/pixcode-builtin-integrity.test.ts`

## 0. Task positioning

This Todo discusses who should prove the business integrity of PixCode Built-in Provider Config and Model Config Rules, and how to divide the work between release flow, shared validation implementation and client running.

The current ruling is: ToDo 18 is a non-newclient built-in business integrity validator, and no false API Key, false Account `accessId` or false Request Auth can be executed to simulate Registry. The Todo 18 client is responsible for the compatibility of Release Envelope, `schemaVersion`, `revision` and existing Provider/Model Config Parser.

## 1. Questions to be discussed further

- Whether the releaseer must prove all the built-in Provider/Model static facts before generating revision;
- How to block the release of the repository's official Domain Parser, avoiding the backend, CI and client maintenance three sets of rules;
- How the static integrity of the API and Request Auth Provider is separated from the executability after account/credential injection;
- whether the `pixcode-builtin validate` release command or equivalent CI entry point is provided;
- The limitations of liability for releasevalidation failure, misrelease and emergency rollback and audit;
- The client needs any minimum business security access other than compatible parsing.

## 2. The border with Todo 18

The following is the list of the most popular video games in Japan. 18

- The two-tier release scheme for Bundled, Remote and Environment Active Cache;
- The following are the results of the review selection, Environment level refresh, Atomic persistence and Source refresh;
- Unparalleled, Schema unsupported, revision, obsolete and disk-failure, keeping current Active Cache.

The following is the list of the most commonly used names for the name "Todo 18":

- The new built-in static integrity rule set;
- The user can use current accounts or Personal Config to determine whether remote release is allowed.
- Release services, release audits or business integrity CI.

This Todo is no longer in the execution sequence and does not block the transfer, cache and refresh capability of Todo 18.
