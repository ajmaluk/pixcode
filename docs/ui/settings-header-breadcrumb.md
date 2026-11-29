# Settings, top bread crumbs.

## Objective

The window drag area at the top of the Settings Content Panel displays the current level and helps users maintain a sense of location between the details of the partition and the interior of the partition.

```text
Current Partition > Partition Internal Details...
```

## Product contracts

- Default Level 1 is the current Settings section title, and does not show a fixed Setup root node. Level 1 allows projection across the source nodes of Settings border when entering plugin management from a stand-alone plugin market `Plugin Marketplace`, to keep the user ' s return path; Directly enters from Settings `Plugins` It's level one.
- (a) The top bar is kept empty only at level 1; Bread crumbs are displayed only after entering a secondary or deeper page-level navigation.
- Divisions can be added to the read-only level of detail. Project Memoory Adds project names and file names in turn, forming `Memory > project > document`.
- Bread crumbs project only the current state of navigation and do not possess or sustain navigation. In addition to the current layer, the upper-level re-use partitions return action and click back to the corresponding level; Keeps read-only text on the current level.
- Separator Use `ChevronRight` and `text-foreground-subtlest`; Use at higher levels `ghost + default` button, default `text-foreground-subtle` Hover is... `text-foreground`; Use the main text for the upper stage. All tiers are cut in single rows and cannot crowd the safe areas on the right, Help, Linux Caption Menu or Windows Caption control.
- Use of Settings Path packagings `px-2.5` horizontal edge, consistent with the compact density of the title bar.
- Bread crumb level and separator sided together `gap-0`, the spacing is provided by the level content itself.
- Current Layer Text Use and `Button size="default"` Same. `text-ui-base/relaxed` Font size, row height and `px-2` Horizontal inner margin.
- Bread crumb container maintained. `pointer-events-none`, the superior buttons are restored on their own `pointer-events-auto` and `[app-region:no-drag]`; The title bar outside the button is still as `[app-region:drag]`.
- When bread crumbs reach level two, hide the duplicated section header from the Settings outer layer (e.g. `Memory`) and remove the original Back button of the details page; Return action is carried uniformly by the bread crumbs upper button. First level page restores section header. The market source path of the plugin is the exception: `Plugin Marketplace > Plugins` The first level is from external sources rather than current section, so content areas continue to be shown `Plugins` Large titles to ensure that the current page title is clear after entering the plugin management; Enter the plugin, MCP or Skill Keep details after `Plugins` Middle level.
- Command, Subagent, MCP, the new/editing title for Hook is used `text-ui-xl`.
- Settings outer section use `text-ui-settings-title lg:text-ui-settings-title-lg`, save narrow screen 24px / 32px row high, `lg` Starts the 30px / 36px row high and zooms with the interface font. Use a special semantic token to avoid direct use of the generic category and breach of the design system inspection.
- Model Settings and Usage Stats do not use bread crumbs; They always retain the broad title of the content area. Model Settings' internal supplier navigation and the Tab of Usage Stats are page-to-page switching and are not promoted to the page level.
- Desktop, common Web and Mobile repeat the same hierarchical syntax; NonElectron Environment Ignored app-region style is fine.

## Status Link

```text
SettingsPage.activeSection ----------------+
                                           |
active section page-level navigation state +--> breadcrumb items --> header
```

The sublevel is displayed only when the section is activated. The old details after switching partitions should not be leaked to other sections.

## Coverage

- Memoory: Project, document.
- Plugin details, installed plugin management; For details, the current layer name and the list card, and the details title are used in a uniform localized display name instead of the in-house canonical name. No Configuration `displayName` , will `cloudbase-skills` This one. `-` / `_` Split Name Formatting As `Cloudbase Skills`. Path to enter the plugin settings directly `Plugins` Start; When entering from the plugin market `Plugin Marketplace` Start with management page and its plugins, MCP, Skill Subpage Save `Plugins` Middle level.
- Subagents, MCP, Comands, Hooks: New or Edit Pages.
- Automation: New or edit pages for scheduled and idle tasks.
- Model Settings ' supplier/supplied navigator, Usage Stats ' Tab, and details, confirmation boxes, authorizations, synchronization, search, screening, scope and internal forms of Skills are not page levels and do not enter bread crumbs. Within Plugins Skill tab details are part of the plugin management subpage, which goes to the breadcrumbs by the plugin path.

## Receiving and Inspection

| ID    | Setup                           | Action                            | Assertions                                                                                  |
| ----- | ------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------- |
| SHB01 | Settings General                | Open Settings                     | Topbar does not show bread crumbs and maintains a drag zone and right side security margin  |
| SHB02 | Memoory List of Items           | Open memory.                      | No bread crumbs shown on topbar                                                             |
| SHB03 | Memoory Project Details         | Click Item                        | Show `Memory > Project name`                                                                |
| SHB04 | Memoory Document Body           | Click File                        | Append File Name                                                                            |
| SHB05 | Memoory Details                 | Return or Switch Section          | The bread crumbs are condensed. No old layers left.                                         |
| SHB06 | Memoory Document Body           | Click Project Button              | Return list of project files with bread crumbs condensed to two                             |
| SHB07 | Any secondary page              | Click on the section button       | Reuse this partition back to the first page                                                 |
| SHB08 | Any secondary page              | Access details                    | Hide outer section large title, do not show duplicate Back                                  |
| SHB09 | Model Settings                  | Switch suppliers or packages      | No bread crumbs on top, content area continues to display large titles                      |
| SHB10 | Usage Stats                     | Toggle Tab                        | No bread crumbs on top, content area continues to display large titles                      |
| SHB11 | List of Settings plugins        | Open Plugin Details               | Show `Plugins > Example Plugin`                                                             |
| SHB12 | Plugin Market                   | Open Market Plugin Details        | Show `Plugin Marketplace > Example Plugin`                                                  |
| SHB13 | Plugin Market                   | Click Management Installed        | Show `Plugin Marketplace > Plugins`, content area reserved `Plugins` Symbol Main title      |
| SHB14 | Market Source Plugin Management | Open Plugin, MCP or Skill Subpage | Show `Plugin Marketplace > Plugins > Current page`; Click `Plugins` Back to Management Page |
