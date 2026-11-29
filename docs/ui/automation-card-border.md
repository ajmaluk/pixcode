# Automation Card borderline regulation

## Objective

Automation of the content of the main view Card must use the same semantics at the same level as the first page of Card to avoid PixCode Dark `border-surface` Or innet shadow too shallow to recognize the card boundaries.

## Visual contract

- First page freetime template card, automated real taskcard, freetime taskcard, time and freetime template card, no task empty and no workspace hints `border-card-border`.
- Card's background, round corner, spacing and interactive status remain the same as the contract, and this time it is only in the synonyms.
- Enter a frame, menu, bullet window, and table partition line to continue using their semantic border and not replace with Card.
- The desktop and Webends share the same styles; PixCode Light with PixCode Dark should not use hard-coding colours.
- Create a new time job to share with the Create Job button at the top right of the new free task details page `Button` It's... `variant="default" size="lg"`, do not import extra `className`; Automate the entry for the front page to maintain its independent style.
- The text of the creation of a time-bound task is also shared with the drop-down segment `Button` It's a default varant; The business layer only maintains a segment layout, with structure reference to the Open sub-button of Changes Summer: `DropdownMenu` Packs the entire rounded container, main button and drop-down Trigger as the same control, with no outer border or additional dividing line, menu from the right side of the combination button `align="end"` Expand.
- Automation of the top right corner of the front page with an empty creation entrance to 28px high `default` Dimensions; Refresh Usage `outline/icon`, drop down the row `icon-md`, so that refreshing and creating operations are high and maintain the primary sublevel.

## Return to the border

- Non-recovery `border-surface` As an automated Card sideline.
- Prohibition of use `shadow-[inset_0_0_0_1px_var(--color-surface)]` Simulates the side of a idle taskcard.
- `AutomationHistoryEmptyState` Use `rounded-xl border border-dashed border-card-border` to ensure that the timing is consistent with the empty status of the "not running records" of the free time details page.
