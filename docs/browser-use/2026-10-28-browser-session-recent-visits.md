# Browser Session Recent Visits

## Scope and Ownership

Desktop embedded Browser and Browser Use share current-session recent-visit lists. Each record contains only `url`, `title`, `faviconUrl`, and `lastVisitedAt`. Lists are held by renderer stores and stored by scope in current Desktop window origins' `localStorage`; closing tabs, switching sessions, or unmounting panels does not clear them, complete application restarts retain recent-visit records without restoring Browser tabs. Records enter neither task snapshots nor mobile replay. Ordinary Web and mobile add no embedded Browser capabilities.

Each tab uses creation-frozen `workspaceKey` (preferring `workspaceIdentity?.trim() || workspacePath`), `remoteSessionId`, and `sessionId` as bucket identities. Human Browser uses `ownerTaskId`; Browser Use uses tabs' own `sessionId`; current active sessions must not be read at navigation completion. Tabs without usable workspace or session identities neither record nor display recent visits. Lists for different sessions, remote connections, and workspaces are mutually invisible; user and Agent pages in the same session share one list.

## Visit Facts

Final URLs are collected only from `<webview>` main-frame `did-navigate` and `did-navigate-in-page` committed navigation events. Only `http:`, `https:`, and `file:` are accepted; `about:blank`, internal bootstrap, `data:`, subframes, address-bar drafts, navigation intents, uncommitted downloads, and failed requests are rejected. State-synchronization `onUrlChange` and `loadURL` receipts are not visit events. Initial page commits from automatic guest recovery after budget restoration or abnormal exits are not new visits and do not change ordering; recovery suppression must bind explicit recovery target URLs and be consumed by the first recordable main-frame commit: identical targets skip; if recovery A redirects and commits B, B is recorded and old targets clear, while subsequent page links, history, or Agent revisits to A update ordering and time normally. When recovery targets fail, are canceled, or active navigation begins, subsequent different-URL user/Agent commits still record. Without usable workspace or session identities (including renderer-reserved encoding `unscoped`), recent-visit buckets are neither created nor read.

Within buckets, deduplication uses complete URLs (including paths, queries, and fragments); each new visit commit moves records to the top and refreshes `lastVisitedAt`, retaining at most 20 entries. At most 50 scopes persist; new scopes beyond limits evict oldest buckets by scopes' latest visit times. Records use existing complete scope keys in independent `localStorage` keys; reads validate scopes, URLs, times, and metadata. Favicons retain original page values in current-run display states; persistent copies accept only HTTP(S) favicon URLs no larger than 2 KiB, writing other values as `null`. Data/file/oversized favicons therefore display during current runs without post-restart recovery. Corrupt individual buckets do not affect other scopes, and unavailable storage does not block Browser. Successful permanent task or session deletion clears all remote-scope history for that workspace/session; archiving does not delete history. Successful clearing of all browser data deletes all history; cache clearing retains it. Browser Use cold recovery retains main shells' `restoreUrl` only as automatic-recovery commit identification targets, without renderer renavigation; URLs observed in the same run take precedence over cold-recovery snapshots. Late page titles and favicons supplement only matching URL metadata in current buckets without changing times or ordering; unchanged in-memory fields do not update stores, and unchanged normalized persisted records do not rewrite `localStorage`. Missing titles display URLs. Closed pages retain entries. Record URLs submit as ordinary web addresses to current blank tabs' existing `openUrl()`; recently closed tab states are not reused.

Each record row ends with an independent X delete button. Deletion uses current tabs' frozen scopes and complete URLs, immediately updating existing stores and persistent copies; it triggers no navigation, closes no pages, changes no other entries' ordering or times, and deletes no identical URLs in other scopes. Deleting the last entry removes that scope's storage key and shows existing blank prompts. Late titles or icons cannot restore deleted records; subsequent real navigation to those URLs records normally.

```mermaid
flowchart LR
    A["Frozen tab scopes<br/>workspace / remote / session"] --> B["Real main-frame navigation commits"]
    B --> C["Recent-visit stores<br/>persisted by scope, at most 20 entries / scope, at most 50 scopes"]
    C --> D["Same-scope blank-tab lists"]
    D --> E["Record clicks: current-tab openUrl"]
    E --> B
    D --> H["X clicks: delete current-scope URLs"]
    H --> C
    F["Title / icon updates"] --> C
    G["Recovery, failures, subframes, address drafts"] -. produce no visits .-> B
```

## Blank-Page Layout Illustration

```text
┌──────────────────────────────────────────────────────────────────┐
│ ←  →  ⟳   [URL input                                      ]  ⋯     │
├──────────────────────────────────────────────────────────────────┤
│                                                                  │
│                 ┌────────────────────────────┐                   │
│                 │        Recent Visits       │                   │
│                 │────────────────────────────│                   │
│                 │ 🌐 Page title    Today 14:32│                   │
│                 │    https://example.com/... │                   │
│                 │ 🌐 Another page Yesterday 09:18│                   │
│                 │    file:///path/to/page... │                   │
│                 └────────────────────────────┘                   │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

With records, "Recent Visits" titles and record lists form compact content blocks horizontally centered in Browser visible areas, with block centers at about 40% of visible-area height; content widths are constrained, blocks scroll internally beyond visible heights, titles are centered, and record rows are left-aligned. Site icons, titles, complete URLs, and localized visit times are clearly readable; lists scroll, list items activate by mouse and keyboard, and URLs truncate in narrow panels while complete addresses remain readable. Without records, current Globe icons and URL-entry prompts continue. Lists remain visible during unsubmitted input; loading, navigation errors, and guest crashes retain their existing states. `<webview>` parent hierarchies and delayed-creation semantics remain stable. Light/dark themes and Chinese/English text scaling are respected.

## Acceptance Scenarios

| ID     | Operation                                                                                                                     | Assertion                                                                                                                                                                                                                                                                               |
| ------ | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BRV-01 | After A navigates pages, open blank tabs; switch to B and open blank tabs                                                     | A shows records, B does not; two sessions in the same workspace do not cross                                                                                                                                                                                                            |
| BRV-02 | After A switches to B, A's background guest completes navigation                                                              | Records remain attributed to A without seizing B's interface                                                                                                                                                                                                                            |
| BRV-03 | Revisit the same URL; titles and icons arrive late                                                                            | URLs retain one entry at the top; metadata updates do not change visit times or ordering; at most 20 entries                                                                                                                                                                            |
| BRV-04 | Close visited tabs; open new blank tabs and click records                                                                     | Lists remain; current tabs lazily create sole guests and navigate to those URLs                                                                                                                                                                                                         |
| BRV-05 | Address drafts, `about:blank`, failed/download navigation, subframe commits                                                   | No invalid visit records are generated; original blank prompts and error/loading states do not regress                                                                                                                                                                                  |
| BRV-06 | Successfully recover existing pages; after recovery A redirects and commits B, page links revisit A                           | Direct A recovery does not move to the top; redirect B records and ends old suppression, subsequent real A moves to the top; failed recovery and Agent navigation await independent acceptance                                                                                          |
| BRV-07 | Narrow panels, light/dark themes, keyboard Tab/Enter, Chinese/English                                                         | Icons, titles, URLs, and visit times are readable; focus and list scrolling work normally                                                                                                                                                                                               |
| BRV-08 | Same-session human tabs and Agent Browser Use tabs; identical paths with different remote identities                          | The former share lists, the latter are strictly isolated; mobile and Web add no Browser state                                                                                                                                                                                           |
| BRV-09 | After visiting pages, fully restart the App and reopen same-scope blank tabs                                                  | Recent visits remain; Browser tabs and guests do not recover                                                                                                                                                                                                                            |
| BRV-10 | Sequentially clear caches and clear all browser data                                                                          | Cache clearing retains recent visits; successful all-data clearing removes recent visits                                                                                                                                                                                                |
| BRV-11 | Archive sessions with recent visits, then permanently delete them                                                             | History remains after archiving; after successful permanent deletion, corresponding workspace/session history keys are deleted and other sessions remain                                                                                                                                |
| BRV-12 | Exceed scope limits, or pages return large data/non-HTTP(S) favicons; repeat identical metadata                               | Scope totals do not exceed 50 and oldest buckets are evicted; favicons do not exceed 2 KiB HTTP(S); repeated metadata triggers no storage writes                                                                                                                                        |
| BRV-13 | After titles complete, pages emit data favicons; emit identical favicons again, then fully restart                            | Current-run lists show page icons, persistent favicons are `null` without duplicate writes; icons do not recover after restart; file/oversized HTTP(S) favicons likewise remain memory-only                                                                                             |
| BRV-14 | Click individual X buttons, switch to sessions containing identical URLs, fully restart, then delete last entries by keyboard | Deletion creates no guests or navigation; other records' ordering is unchanged and other sessions are unchanged; deleted entries do not recover after restart; deleting last entries shows blank prompts and removes scope keys; X controls have localized prompts and accessible names |

Desktop E2E candidates first enter `manual-review/pending`; before manual review and promotion, they must not count as formal regression coverage.
