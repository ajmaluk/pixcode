# CUA authority verdict deduplication audit

Status: implementation contract

## Goal

Audit the whole verdict chain of official CUA, from producer identity/foreground verification to consumer media projection,
deleting duplicate state that would override an authoritative result with a weaker mirror, downgrade a concrete conflict into success, or has no reader at all;
while preserving TOCTOU re-checks across asynchronous boundaries and the independent invariants borne by different layers.

## Verdict principles

```text
Same fact, same point in time
  authoritative source has already given a verdict
    └─ cache / mirror / weaker source must not re-veto or re-allow

Across await / native dispatch / hook / provider projection
  system state may already have changed
    └─ re-check at the new point in time is kept (TOCTOU gate)

Different invariants
  identity / focus / raster bytes / adjacency / budget
    └─ each kept; they must not be merged just because all "checks failed"
```

This round's concrete authority map:

```text
producer direct applicationInfo(pid)
  ├─ exact result ───────────────> PID identity authority
  ├─ absent/error ───────────────> exact listApplications(pid) availability fallback
  └─ concrete conflicting PID ──> fail closed (must not be whitewashed by the list)

producer activateAppFrameSurface
  ├─ LiveFrontmostPid + exact focus ──> activation transaction authority
  └─ later captureApp exact surface ──> later TOCTOU identity/focus check (kept)

consumer official MCP authority
  └─ modelContentProtection=official_cua_frame_v1 ──> the sole Host protection switch

consumer provider projection
  image immediately followed by image_ref ──> one deliverable coordinate pair
  orphan image_ref / unrelated image ───────> whole result unavailable
```

## Accepted cases and pruning

| Case         | Input                                                                                                            | Expected                                                             | Evidence                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------- |
| CUA-AUTH-01  | direct PID lookup returns a concrete different PID while the list contains the requested PID                     | Reject immediately; no launch, no activate                           | producer unit              |
| CUA-AUTH-02  | direct PID lookup is absent or temporarily throws, and the list has the unique requested PID                     | Allow the exact PID fallback                                         | producer unit              |
| CUA-AUTH-03  | native surface activation has proven the WindowServer foreground, but the app-list active mirror lags afterwards | Do not override the native success                                   | producer unit + live macOS |
| CUA-AUTH-04  | native success lacks or mismatches the foreground PID                                                            | fail closed                                                          | producer unit              |
| CUA-AUTH-05  | after activation, the exact surface is replaced or loses focus                                                   | later TOCTOU gate fail closed                                        | producer unit              |
| CUA-MEDIA-01 | deliverable image and image_ref are directly adjacent                                                            | Keep the atomic pair and order                                       | adapter unit               |
| CUA-MEDIA-02 | whitespace or any block sits between image and image_ref                                                         | Whole result errors; frame_id is not exposed                         | adapter unit               |
| CUA-MEDIA-03 | the result has a deliverable unrelated image plus an orphan image_ref                                            | The unrelated image cannot authorize the orphan; whole result errors | adapter unit               |
| CUA-HOST-01  | authority-verified official CUA registration                                                                     | Only sets `modelContentProtection`; no parallel preserve flag exists | core unit + typecheck      |

Pruning conclusions:

- No new conversation session state combinations are added; the change does not touch desktop continuous, mobile
  replayable, owner/lease, queue, or workspace identity.
- The live postconditions of Windows/Linux activation are per-platform independent facts, not derived from macOS
  native surface authority; this round runs only static/unit regression for them and does not claim live platform passes.
- The executor's final attestation after hooks, frontmost re-checks before global keyboard dispatch and between stepped dispatches, and exact surface capture after activation all cross mutable points in time and are explicitly kept.
- The media bridge's inbound integrity and the adapter's provider deliverability are different invariants and are explicitly kept;
  the adapter only tightens "each reference must be directly adjacent to its own raster" and does not guess authority by tool name.

## Acceptance

- First make the above negative cases fail on the old implementation, then apply the minimal fix;
- Producer/consumer related targeted tests all green;
- Producer full tests, consumer typecheck, lint, and affected unit tests all green;
- A real macOS model covers at least one observation, file-panel activation/upload, and subsequent input;
- The MR stays Draft until the audit completes; afterwards re-run review/gate before restoring Ready.
