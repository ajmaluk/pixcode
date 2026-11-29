# Message Body Link Right Key Menu

In the newsstream HTTP/HTTPS The right-click menu of links is shown in the following order:

| Group | Chinese                   | English         | Icons and Behaviours                                                  |
| ----- | ------------------------- | --------------- | --------------------------------------------------------------------- |
| Open  | Yes. PixCode Centre Opens | Open in PixCode | `PanelRight`; Call the existing mandatory internal browser portal     |
| Open  | Open in Browser           | Open in browser | `ExternalLink`; Call the existing mandatory external browser portal   |
| Copy  | Copy Link                 | Copy link       | `Copy`; Complete Original URL Writing to the current client clipboard |

Both open options are adjacent, and only a dividing line is shown before the Copy Link. The menu returns the shared ContextMenu style, retaining deep-seated themes, keyboard operations and narrow screen positioning. Full display in Chinese and English. Copy that. URL, contains query parameters and clips, not a link display text; Copy does not open the page. Clipboard is not available or is written to record UI Warning, and does not create unprocessed Protection.

```text
Right click link → same menu
             ├─ Open in PixCode → Existing onOpenExternalUrl
             ├─ Open in browser → existing platform.openExternal
             └─ Copy link → Current client navigator.clipboard
```

Normal Click and Ctrl/Cmd Click to select the target to keep the current rule. Web Consumers without Disktop PlatformProvider maintain open echoes; Copying does not require Disktop projecter, does not call remote clipboard. This time only adjusts the text link menu, and not the preview card and file link menu.

Receiving and Inspection: MLC01 Overwrite right-hand text flow, text/ icons/grouping, two open targets and complete URL Reproduction; The component test supplements no Desktop projector, copy failure and Chinese English; Use of visual inspection PixCode Light / PixCode Dark and narrow layout. Physicophones and Windows/Linux Evidence of the physical presence is recorded separately.
