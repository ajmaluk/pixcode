# Task Item Title Overflow

Workspace Task titles are not shown when the task headers are beyond the available width `...` ellipses.

Rule of achievement:

- Keeps the title single-line display to avoid long headings keeping the sidebar list high.
- Only the browser's real layout is satisfied `scrollWidth > clientWidth` , and only when the right step is enabled; Full visible short title is not mounted.
- Remeasure when the header or container size changes: Add a mask when the spill has never been transformed into a spill and removes the mask when the spill returns to full visible.
- Keeps text continuity beyond the partial use of the right-hand gradual effect consistent with the grouped taskrow.
- Mouse hover reaches the entire task item for 1 second, and spills the title to a one-way seamless horse-walking light: the orbital content is " Full title + Fixed Space + Copy Title". The mouse should also be scrolled at the time, state or area of operation in the row; Any departure from the line during the waiting period or during the rolling period should be cancelled and the static status restored immediately.
- (a) After a " full title width + spacing " has been moved by a horselight, a copy of the title coincides with the original title starting point; Stay in this image for two seconds, and reset directly to the frame and continue the next round. Because the two texts are identical, they are not inverted and do not jump.
- The speed of the walker is calculated by the full header width to avoid excessive variations in the speeds after a fixed length of time for different length headings; Restoring the header start position and the right side of the header as soon as the mouse moves out.
- (b) The static state is only invisible on the right side of the title; 150 ms inside the horselight after it starts moving, restores the left side of the ground, leaving the text from the left side and entering the field from the right side without the hard edge.
- When the end of the first title reaches the left edge, the left side disappears immediately and does not fade out of the 24px distance between the title and the copy. Only the right side will remain invisible during the entry of a copy, alignment and the subsequent two-second stay to ensure that the header is fully visible at the beginning. The loop is reset and then the next round of moves returns to the left side of the hidden.
- Title copy must be set `aria-hidden`, avoid re-reading the task name by assistive technology.
- `prefers-reduced-motion: reduce` The use of the walker lamps is banned and only static is kept.
- name does not render raw `title` property, only use a walker to display the full content and avoid the browser hint box blocking the title.
- Gradually only function on the task title text itself, without affecting the right-hand time, change summary, permission labels and hover operation buttons.
- Workspace Header task name does not use this rule, keep it as it is `truncate` / `...` Cut-off programme.

This constraint applies to both the desktop sidebar and the cell phone remote-controlled tasklist because both ends are duplicated `TaskListItem` UI.

Grouped taskrow returns the same set of spill measurement and creeping components, avoiding different titles for the default list, Timeline and Grouped view.
