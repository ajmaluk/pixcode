import { createLucideIcon, type IconNode } from "lucide-react";

// Icons for the three modes of dynamic workflow (docs/dynamic-workflow/launch.md "The user's choice"): All from Lucide
// Starting from the two boxes and connections of Workflow, it is rendered with Lucide to inherit the theme foreground color, global line width and level transparency.
const WORKFLOW_FIRST_BOX_AND_LINK: IconNode = [
  ["rect", { width: "8", height: "8", x: "3", y: "3", rx: "2", key: "first" }],
  ["path", { d: "M7 11v4a2 2 0 0 0 2 2h4", key: "link" }],
];
const WORKFLOW_SECOND_BOX: IconNode[number] = [
  "rect",
  { width: "8", height: "8", x: "13", y: "13", rx: "2", key: "second" },
];

/** Always on: complete workflow. */
export const DynamicWorkflowAlwaysOnIcon = createLucideIcon("DynamicWorkflowAlwaysOn", [
  ...WORKFLOW_FIRST_BOX_AND_LINK,
  WORKFLOW_SECOND_BOX,
]);

/** Enabled by command: The dotted line in the second box indicates that it will wait for the command to land. */
export const DynamicWorkflowOnCommandIcon = createLucideIcon("DynamicWorkflowOnCommand", [
  ...WORKFLOW_FIRST_BOX_AND_LINK,
  [
    "rect",
    { width: "8", height: "8", x: "13", y: "13", rx: "2", strokeDasharray: "2 2", key: "second" },
  ],
]);

/** Close: Add a slash to the workflow. */
export const DynamicWorkflowOffIcon = createLucideIcon("DynamicWorkflowOff", [
  ...WORKFLOW_FIRST_BOX_AND_LINK,
  WORKFLOW_SECOND_BOX,
  ["path", { d: "M4 20 20 4", key: "slash" }],
]);
