# Settings Search Input

Skills, Hooks, Comands, MCP, Subagents and plugin market search boxes are used for re-use `SettingsSearchInput`:

- `Input size="lg"`
- Height `h-9`
- Round Angle `rounded-xl`
- Left Search Icon `size-4`
- Enter content left-left white `pl-9`
- Colour, Border, Hover and Focus State Succession Criteria `Input`

The page can only be controlled width and layout through a container class, and the geometric styles above cannot be overridden.

Skills uses the same status filter as the Subagents search box on the right `h-9 rounded-xl`, keep peer controls in contours.

## Global setting of search portals

The sidebar Search Settings is the button that opens the search window, not the search input box on the above page. Its height and round angles are consistent with the Return Workspace button: `Button size="lg"`,`rounded-xl`, 32 px height at expansion; A narrow screen icon mode `max-lg:size-10`(40px). Use both when expanding `px-1.5`(6px) Horizontal inner margins, `size-4` Icons and `gap-2` An icon corresponds to the starting position of the text. Keeps the original border, colour and opening the search window.
