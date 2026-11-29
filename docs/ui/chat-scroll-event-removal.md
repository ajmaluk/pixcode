# Chat Scroll Events (current facts)

Old Remove onScroll/ResizeObserver The program has been replaced by a V4 virtual time line. Current `ConversationTimeline` Use:

- `onScroll` Determination of user position and follow-bottom;
- `ResizeObserver`/ Dynamic altimeter maintenance current row height;
- virtualizer controls visible turn rendering;
- The bottom button helps the user to restore automatic follow.

These events only maintain UI view status and do not affect conversion seq/projection.
