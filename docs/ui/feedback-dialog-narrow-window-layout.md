# A narrow window layout for feedback windows

## Background

The minimum width of the main desktop window is 480 px. Feedback window (%2)`FeedbackCenter`) Width in a narrow window `100vw - 2rem`. Buttons in languages such as Japanese and Russian are about twice as long as in Chinese, for example, three buttons at the bottom:

| Languages | My feedback. | Cancel | Submission of feedback |
| --------- | ------------ | ------ | ---------------------- |
| Chinese   | 99px         | 51px   | 79px                   |
| Japanese  | 181px        | 91px   | 161px                  |

## Problems (recovered)

When the main window is less than approximately 535 px, the Japanese feedback window is 501 px wide, greater than the bullet window can see 446 px:

- The initial state is down, the buttons are off and the submission buttons are not fully displayed.
- After focusing on the right side control, the browser scrolls the contents of the bullet window horizontally at 55px, which is blocked on the left side.

There are two reasons for this:

1. `DialogContent` Yes. `display: grid` But there's no declared orbit, and the hidden column is `auto`, will be increased by the minimum width of the sub-elements, beyond the bullet window itself. `max-width`.
2. The three buttons at the bottom of the feedback window are not constricted. The button group "Cancel / Submit" is: `shrink-0`"My feedback," though. `min-w-0`but `Button` Base Style Auto-Show `shrink-0` There is no contraction in practice. The minimum width of the line after the file has been lengthened exceeds the width of the bullet window. Blast the window. `overflow: hidden` It's just a hidden spill, and it's still rolling when it's focused.

## Rule

- `DialogContent` . The column orbit is fixed to `minmax(0, 1fr)` The contents of the bullet window never exceed the width of the bullet window itself, the long contents are changed or cut by internal elements, and the window is not allowed to be stretched.
- The bottom line of the feedback window must be fully visible at the width of any supported interface language, a minimum window of 480px:
  - Can not delete folder:%s: No such folder
  - "My Feedback" is a secondary entry, a visible statement. `shrink`, text is cut and icon is kept when space is not available, complete text is passed `title` Hint.
- Feedback window at any window width `scrollWidth` Must be equal to `clientWidth`, horizontal scrolling is not allowed.

## Receiving and Inspection

- Japanese interface, window width 480px: feedback window title, closing button, and three bottom buttons are all in the bullet window; Focus all controls in turn, bullet windows. `scrollLeft` Hold on a zero.
- The Chinese-English interface is configured under 480px and 1200px to match the pre-repair layout.
