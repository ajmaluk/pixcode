# Project sidebar width stability

2026-09-11 User feedback "shows more" continues to flash while still and is right; This article supplements the layout boundaries of the virtual project spec.

The width of a single column of the project/task partition is determined by the width available in the sidebar. The title of the mission and a copy of the mobility lamp cannot support the partition; The header spills are managed by the original TaskTitleOverflowText, and the number of page breaks is still managed by ProjectTaskRows. The width and horizontal position of the page break entry remain stable. 2026-09-15[Page Break Text Specification](../../ui/sidebar-show-more-typography.md) The normal list has been closed to 5 articles per page and the text indents have been retained; This return follows this subsequent specification and no longer requires the old medium or 20 articles per page.

```text
Available width of sidebar -> Partition column width -> Title overflow detection -> Title copy
                   ^                         |
                   +------ Reverse spreading is prohibited ------+
```

♪ Fixing in ♪ project-sidebar (a) The minimum width of the UI module to which Grid separate columns are bound; Reuses the original column spacing, folding, task title, page break and data owner without adding status, observer or timer. Share this layout with desktop and cell phones without changing the layouts of desktops/ replayable and host/ CLI Data links.

Receiving and Inspection VP-WIDTH-01(accepted / pending): Real Electron renderer uses isolation HOME (a) Index of synthetic missions, with 25 cross-sections of the project with each of the mission area; No request for provider.(a) To observe a time window in a static manner, with no horizontal spills in the partition, no jumping in the width of the button and no horizontal jumps at the page break entrance; Click "Show More" in turn to move on 5 ~10 ~15 ~20 ~25. Check the dark theme and normal/narrow partition width. Synthetic index is only used for layout and page break, and does not prove session recovery or CLI Synchronize.
