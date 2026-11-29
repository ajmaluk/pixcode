# Git File Change Searches Only Expands Files, Unpositioned Text

Status: needs-triage

2026-10-17 Turning Back Rewind. Record business anomalies as required by users, keep E2E Failure asserted that no business changes would be achieved.

- Example:`packages/desktop/test/e2e/conversation-session/presentation/manual-review/pending/conversation-session-chat-find-refocus.test.ts`.
- Prefix: 1300 row changes in the real Git warehouse, line 80 with a single mark; Session length text by case-local Provider True return.
- Revert: Open task search, complete the first position of the session range and the last/next/Enter/Shift+Enter returns, then switch to file change range, and search for the unique tag.
- Actual: results counted `1/1`, the document has been launched; Git scroll container `scrollTop=0` Altitude `686px`, hit the text from the centre of the visual mouth `1239px` In 20 seconds, we still haven't located. The four duplicate navigations of the session range have been passed.
- Evidence of realization: `packages/ui/src/GitPane.tsx` Calculating global hits to expand the file and pass the virtual list `scrollToIndex` (a) Positioning file lines; The line position of the command is not currently passed to the diff display layer, nor is the real text rolling hit. The location of a file entry cannot replace the internal text position of the document.
- Operation evidence:`pending-promotion-repair-proof-current-1-1-20261016-02001f1247` It's... `test-results.ndjson`, failed video and desktop log.
- Specifications:[Find result navigation syntax](../../ui/chat-find-placement.md) Both ranges are required to be put back in the middle. The assertion cannot be reduced to validate counts or spreads only.

```mermaid
flowchart LR
  A[Enter unique query terms] --> B[Result count 1/1]
  B --> C[expand target file]
  C --> D [virtual list location file item]
  D --> E[The hit text in the file is still outside the viewport]
```

(a) Acceptance and acceptance: the first search and repeated navigation after roll-out will be centered; The sessions and documents are in both ranges and the four navigational portals are passed. The precise restoration programme still needs to be determined in combination with the text of the renderinger ' s high-light and virtual rolling attribution.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-904-pending-20261019` Record file range search again `1/1` And, excepted = True, hit the center of the viewer, 1239 px, scrollTop=0, viewportHeight=686px; The internal location of the document is still not complete.
