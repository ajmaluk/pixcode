# Workspace Sidebar Scroll Mask

## Objective

When a vertical scrollbar appears in the workspace viewbar list, apply the top and bottom to the list scroller itself. `mask-image`, the hint still has something to scroll on.

## Current behaviour

- Only when the workspace list contains content above the visual area is displayed.
- The top mark is displayed when the top of the list has elements that can be viewed in the last look; It's going to disappear when you get back on top.
- The bottom mark is displayed when there are elements at the bottom of the list that can continue to scroll down; Scrolls at the bottom and disappears automatically.
- Mask only functions in the scroll area of the workspace list itself, without affecting the bottom account/set.

## Achieved position

- List of scroll containers with mask: `packages/ui/src/WorkspaceSidebar.tsx`

## Statement of achievement

- Use of scrolling containers `scrollTop / clientHeight / scrollHeight` It is decided whether it can continue rolling upwards or downwards.
- Keep the direction for the scrolling container only if content can continue up or down `mask-image`; Roll to the border and remove the corresponding mark.
- At the same time, listen to changes in the size of the rolling and content packagings to ensure that the mask status is updated simultaneously as workspaces are expanded, tasks change, and windows change in size.
