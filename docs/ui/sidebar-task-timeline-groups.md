# Sidebar Task Timeline Groups

Timeline view of Sidebar groupes the time by the current sorting field:

- `updatedAt`: Sorts to be used when updating.
- `createdAt`: Sort to use when creating.

Grouping order from specific to rough particle size:

1. Today
2. Yesterday.
3. 2 days ago / 3 days ago
4. This week
5. Last week.
6. Current Month
7. Last Month
8. Even earlier.

Week groups determine the starting point for the natural week according to the current UI language: English is Sunday and Chinese is Monday. Grouping logic is used only at UI level, service still provides only task timetamps and avoids sinking displays or locale rules to task data level.
