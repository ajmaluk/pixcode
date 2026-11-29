// Generated from plugins/plugins-data.js (single source of truth for the catalog).
export interface Plugin {
  slug: string;
  name: string;
  pkg: string;
  category: string;
  icon: string;
  tagline: string;
  description: string;
  does: string[];
  prompts: string[];
  requirements: string;
  defaultEnabled: boolean;
}
export const CATEGORIES = ["Code", "Design", "Office", "Automation", "Mobile"] as const;
export const PLUGINS: Plugin[] = [
  {
    slug: "github",
    name: "GitHub",
    pkg: "@pixcode/github-plugin",
    category: "Code",
    icon: "/plugins/icons/github.png",
    tagline: "Repositories, issues, and pull requests in your agent loop.",
    description:
      "Work with GitHub repositories, issues, and pull requests through the GitHub CLI. The agent can open and review pull requests, read and triage issues, inspect review threads, check CI status, and prepare commits \u2014 without leaving the conversation.",
    does: [
      "Create and update GitHub issues with labels, assignees, and milestones",
      "Open pull requests, request reviews, and respond to review threads",
      "Inspect CI check runs and workflow status for a branch",
      "Search repositories and read files, diffs, and commit history",
    ],
    prompts: [
      "Open a pull request for this branch and describe the changes",
      "Summarize the open issues on this repo and propose a triage order",
      "Why did the CI run on feat/login fail? Check the logs and fix it",
      "Review the changes on PR 42 and leave comments on anything risky",
    ],
    requirements:
      "Connect your GitHub account in the app. The plugin drives the GitHub CLI (gh), so install and authenticate gh once \u2014 PixCode handles the rest.",
    defaultEnabled: false,
  },
  {
    slug: "gitlab",
    name: "GitLab",
    pkg: "@pixcode/gitlab-plugin",
    category: "Code",
    icon: "/plugins/icons/gitlab.png",
    tagline: "Merge requests, pipelines, and issues through the GitLab CLI.",
    description:
      "Work with GitLab projects, issues, merge requests, and pipelines through the GitLab CLI. The agent can draft merge requests, inspect pipeline failures, and keep multi-repo issue workflows moving.",
    does: [
      "Create merge requests with titles, descriptions, and reviewers",
      "Inspect pipeline status and diagnose failing jobs",
      "Read, create, and update project issues",
      "Search across GitLab projects you have access to",
    ],
    prompts: [
      "Create a merge request for the auth refactor branch",
      "Which pipeline jobs failed on the latest main run, and why?",
      "List this week's open merge requests assigned to me",
      "Draft issue descriptions for these three crash reports",
    ],
    requirements:
      "Connect your GitLab account in the app. The plugin drives the GitLab CLI (glab), so install and authenticate glab once.",
    defaultEnabled: false,
  },
  {
    slug: "node-repl-host",
    name: "Node REPL",
    pkg: "@pixcode/node-repl-host",
    category: "Code",
    icon: "/plugins/icons/node-repl-host.png",
    tagline: "A persistent Node.js runtime the agent can execute in.",
    description:
      "A long-lived Node.js REPL hosted inside the agent session. The agent evaluates JavaScript against your project data, tests hypotheses, transforms files, and shares one runtime with other plugins \u2014 results stay in memory across steps.",
    does: [
      "Execute JavaScript snippets inside your project context",
      "Share one runtime with Browser Use and Computer Use through node_repl",
      "Prototype transformations before writing them into files",
      "Inspect objects, run calculations, and verify logic interactively",
    ],
    prompts: [
      "Use the REPL to test how this function handles empty input",
      "Parse the CSV in /data and compute the monthly totals",
      "Try three regex variants in the REPL and pick the fastest",
    ],
    requirements: "None \u2014 enabled by default and starts with the app.",
    defaultEnabled: true,
  },
  {
    slug: "skill-creator",
    name: "Skill Creator",
    pkg: "@pixcode/skill-creator-plugin",
    category: "Code",
    icon: "/plugins/icons/skill-creator.png",
    tagline: "Create, edit, and validate reusable PixCode skills.",
    description:
      "Package domain guidelines and repeatable workflows into portable SKILL.md bundles. The agent scaffolds skill directories, writes frontmatter and instructions, validates structure, and keeps skills consistent with the PixCode skill spec.",
    does: [
      "Scaffold a new skill with the correct directory layout",
      "Edit SKILL.md frontmatter, description, and references",
      "Validate skills against the current skill spec",
      "Package finished skills for sharing or bundling",
    ],
    prompts: [
      "Create a skill for reviewing accessibility in React apps",
      "Turn our team's code-review checklist into a skill",
      "Validate the skills in this repo and fix spec violations",
    ],
    requirements: "None \u2014 works out of the box.",
    defaultEnabled: true,
  },
  {
    slug: "plugin-creator",
    name: "Plugin Creator",
    pkg: "@pixcode/plugin-creator-plugin",
    category: "Code",
    icon: "/plugins/icons/plugin-creator.png",
    tagline: "Scaffold and publish your own PixCode plugins.",
    description:
      "Create new agent plugins with typed tool manifests, schemas, and runtime hooks. The plugin validates package structure, wires marketplace metadata, and can register a dev marketplace so you can install your plugin locally.",
    does: [
      "Scaffold plugin directories with .pixcode-plugin manifests",
      "Generate plugin.json specs, skills, and command entries",
      "Validate plugins before distribution",
      "Register a local dev marketplace for testing installs",
    ],
    prompts: [
      "Create a basic plugin that adds a /deploy command",
      "Validate my plugin at ./my-plugin and fix the manifest",
      "Register this plugin in a dev marketplace so I can test it",
    ],
    requirements: "None \u2014 works out of the box.",
    defaultEnabled: true,
  },
  {
    slug: "android-emulator",
    name: "Android Emulator",
    pkg: "@pixcode/android-emulator-plugin",
    category: "Mobile",
    icon: "/plugins/icons/android-emulator.png",
    tagline: "Drive Android Virtual Devices and verify app behavior.",
    description:
      "Control Android Virtual Devices directly from the agent: boot emulators, install APK builds, launch activities, take screenshots, and verify mobile app interactions end to end.",
    does: [
      "List, create, boot, and shut down Android Virtual Devices",
      "Install APKs and launch app activities on the emulator",
      "Capture screenshots and inspect the current UI state",
      "Verify flows: navigate screens, tap through flows, confirm results",
    ],
    prompts: [
      "Boot the Pixel 7 emulator, install the debug APK, and open the login screen",
      "Screenshot the settings page and check the layout on a small screen",
      "Verify the logout flow ends back on the login screen",
    ],
    requirements:
      "Requires Android Studio or the Android SDK with at least one emulator (AVD) configured on your machine.",
    defaultEnabled: true,
  },
  {
    slug: "ios-simulator",
    name: "iOS Simulator",
    pkg: "@pixcode/ios-simulator-plugin",
    category: "Mobile",
    icon: "/plugins/icons/ios-simulator.png",
    tagline: "Launch Xcode simulators and verify iOS builds on macOS.",
    description:
      "Launch Xcode simulators on macOS to install and test iOS builds. The agent boots devices, installs apps, captures screenshots, and checks accessibility views so mobile UI issues surface early.",
    does: [
      "List, boot, and shut down iOS simulators",
      "Install and launch .app bundles on a simulator",
      "Capture screenshots for visual verification",
      "Inspect the accessibility tree of the running app",
    ],
    prompts: [
      "Boot an iPhone 16 simulator and install the latest build",
      "Screenshot the onboarding flow after each step",
      "Check the accessibility labels on the profile screen",
    ],
    requirements: "Requires macOS with Xcode installed (for simulators and build products).",
    defaultEnabled: true,
  },
  {
    slug: "design",
    name: "Design",
    pkg: "@pixcode/design-plugin",
    category: "Design",
    icon: "/plugins/icons/design.png",
    tagline: "Web design drafts, prototypes, and decks.",
    description:
      "Produce design drafts, prototypes, and decks: landing pages, app UI, design-system driven components, and multi-page HTML decks. Pick and edit results locally in the built-in browser on desktop workspaces.",
    does: [
      "Design landing pages and marketing sites from a brief",
      "Generate design tokens and accessible component skeletons",
      "Audit pages for design consistency and accessibility",
      "Build multi-page HTML presentation decks",
    ],
    prompts: [
      "Design a landing page for a budgeting app",
      "Build an 8-page HTML deck for our investor update",
      "Audit this page's design tokens and fix contrast issues",
    ],
    requirements:
      "None for generation. Picking and editing designs locally uses the built-in browser on desktop workspaces.",
    defaultEnabled: true,
  },
  {
    slug: "canva",
    name: "Canva",
    pkg: "@pixcode/canva-plugin",
    category: "Design",
    icon: "/plugins/icons/canva.png",
    tagline: "Create and manage Canva designs from the conversation.",
    description:
      "Create and manage Canva designs through a configured Canva MCP connection. The agent drafts social graphics, brand templates, and exports finished assets into your project.",
    does: [
      "Create new Canva designs from a text brief",
      "Edit existing designs: text, elements, and layout",
      "Export assets (PNG, PDF) straight into your workspace",
      "Keep brand templates consistent across assets",
    ],
    prompts: [
      "Create a launch announcement graphic for our changelog",
      "Export the latest Instagram post design as PNG",
      "Update the pricing slide in our brand template",
    ],
    requirements:
      "Needs your Canva account: connect a Canva MCP connection in the app before first use.",
    defaultEnabled: false,
  },
  {
    slug: "image-search",
    name: "Image Search",
    pkg: "@pixcode/image-search-plugin",
    category: "Design",
    icon: "/plugins/icons/image-search.png",
    tagline: "Find illustrations and reference images.",
    description:
      "Multimodal web image search for technical and design prompts. The agent finds reference images, illustrations, and visual assets, then reasons about them \u2014 no tab switching.",
    does: [
      "Search the web for reference images and illustrations",
      "Inspect results visually and pick the best candidates",
      "Feed found references into design and frontend work",
    ],
    prompts: [
      "Find reference images of bento-grid dashboard layouts",
      "Search for an illustration style that fits a fintech brand",
      "Look up examples of empty states for file managers",
    ],
    requirements: "None \u2014 works out of the box.",
    defaultEnabled: true,
  },
  {
    slug: "documents",
    name: "Documents (DOCX)",
    pkg: "@pixcode/documents-plugin",
    category: "Office",
    icon: "/plugins/icons/documents.png",
    tagline: "Create, read, and edit Word documents.",
    description:
      "Produce, style, and edit Word (.docx) documents with a dedicated production skill: reports, specifications, and structured documents with headings, tables, and styling \u2014 plus an in-app viewer.",
    does: [
      "Generate .docx reports and specifications from content",
      "Read and extract content from existing documents",
      "Apply consistent styles, headings, tables, and lists",
      "Preview documents in the built-in viewer",
    ],
    prompts: [
      "Write a one-page project brief as a Word document",
      "Turn this meeting transcript into a formatted spec",
      "Read the RFP at ./rfp.docx and summarize the requirements",
    ],
    requirements: "None \u2014 works out of the box.",
    defaultEnabled: true,
  },
  {
    slug: "presentations",
    name: "Presentations (PPTX)",
    pkg: "@pixcode/presentations-plugin",
    category: "Office",
    icon: "/plugins/icons/presentations.png",
    tagline: "Generate and edit PowerPoint decks.",
    description:
      "Generate slide decks and PowerPoint (.pptx) architecture walkthroughs with dedicated production skills \u2014 structured layouts, speaker notes, and diagrams, with an in-app viewer for review.",
    does: [
      "Build .pptx decks from outlines or existing docs",
      "Apply consistent layouts, colors, and typography",
      "Add architecture and flow diagrams to slides",
      "Preview decks in the built-in viewer",
    ],
    prompts: [
      "Create a 6-slide deck introducing our release",
      "Turn the architecture doc into a walkthrough deck",
      "Read deck.pptx and rewrite slide 3 with real numbers",
    ],
    requirements: "None \u2014 works out of the box.",
    defaultEnabled: true,
  },
  {
    slug: "spreadsheets",
    name: "Spreadsheets (XLSX)",
    pkg: "@pixcode/spreadsheets-plugin",
    category: "Office",
    icon: "/plugins/icons/spreadsheets.png",
    tagline: "Excel workbooks, formulas, and data conversions.",
    description:
      "Generate Excel (.xlsx) workbooks with formulas, multiple sheets, and formatting; validate calculations and convert between spreadsheets and CSV.",
    does: [
      "Create .xlsx workbooks with styled sheets and formulas",
      "Read, filter, and transform tabular data",
      "Validate formula results before writing",
      "Convert CSV to Excel and back",
    ],
    prompts: [
      "Build a budget tracker workbook with a summary sheet",
      "Read sales.xlsx and pivot revenue by region",
      "Convert this CSV export into a formatted Excel file",
    ],
    requirements: "None \u2014 works out of the box.",
    defaultEnabled: true,
  },
  {
    slug: "pdf",
    name: "PDF",
    pkg: "@pixcode/pdf-plugin",
    category: "Office",
    icon: "/plugins/icons/pdf.png",
    tagline: "Extract, generate, and process PDFs.",
    description:
      "Extract text and tables from PDFs, generate paginated reports, and process forms with dedicated production skills \u2014 reliable reading of long documents into the agent context.",
    does: [
      "Extract text, tables, and structure from PDF files",
      "Generate PDFs: reports, invoices, and one-pagers",
      "Fill and process PDF forms",
      "Summarize long documents page by page",
    ],
    prompts: [
      "Extract the pricing tables from vendor-proposal.pdf",
      "Generate a PDF invoice for this month's work",
      "Summarize this 40-page contract by section",
    ],
    requirements: "None \u2014 works out of the box.",
    defaultEnabled: true,
  },
  {
    slug: "computer-use",
    name: "Computer Use",
    pkg: "@pixcode/pixcode-cua-plugin",
    category: "Automation",
    icon: "/plugins/icons/computer-use.png",
    tagline: "The agent drives your desktop apps end to end.",
    description:
      "OS-level GUI automation: the agent drives the mouse, keyboard, and UI elements to finish real desktop tasks \u2014 with explicit permission boundaries so you stay in control.",
    does: [
      "Move the cursor, click, and type in desktop applications",
      "Capture the screen to understand the current UI state",
      "Complete multi-step flows across apps (settings, installers, forms)",
      "Respect permission boundaries you set before acting",
    ],
    prompts: [
      "Open System Settings and enable Night Shift from 22:00 to 07:00",
      "Walk through this installer and capture a screenshot at each step",
      "Fill the form in this app using the data from contact.csv",
    ],
    requirements:
      "Grant Screen Recording and Accessibility permissions when your OS asks \u2014 automation cannot run without them.",
    defaultEnabled: true,
  },
  {
    slug: "browser-use",
    name: "Browser Use",
    pkg: "@pixcode/browser-use-plugin",
    category: "Automation",
    icon: "/plugins/icons/browser-use.png",
    tagline: "Operate the built-in browser to verify real pages.",
    description:
      "Operate the built-in PixCode browser, inspect pages, and verify interactions. The agent opens live URLs, clicks through flows, checks rendering, and confirms behavior after code changes.",
    does: [
      "Open pages in the built-in browser and take snapshots",
      "Click, type, and navigate through real web flows",
      "Verify layout, content, and console output after edits",
      "Check responsive behavior across viewports",
    ],
    prompts: [
      "Open localhost:3000 and verify the new hero renders",
      "Fill the signup form and confirm the success state",
      "Check this page at mobile width for horizontal overflow",
    ],
    requirements: "None \u2014 enabled by default. Uses the built-in browser, no external setup.",
    defaultEnabled: true,
  },
  {
    slug: "visualize",
    name: "Visualize",
    pkg: "@pixcode/visualize-plugin",
    category: "Automation",
    icon: "/plugins/icons/visualize.png",
    tagline: "Interactive charts and rich previews in chat.",
    description:
      "Create interactive charts, explanations, and design previews in the conversation: interactive HTML artifacts, Mermaid state charts, calendars, and rich data tables you can actually use.",
    does: [
      "Render interactive charts and data tables in chat",
      "Draw Mermaid state and flow diagrams",
      "Build calendar and scheduling previews",
      "Keep artifacts tweakable \u2014 ask for changes in place",
    ],
    prompts: [
      "Chart our monthly dependency-update counts as a line chart",
      "Draw the checkout state machine as a Mermaid diagram",
      "Show this sprint's tasks as an interactive table",
    ],
    requirements: "None \u2014 works out of the box.",
    defaultEnabled: false,
  },
  {
    slug: "pixcode-site",
    name: "PixCode Sites",
    pkg: "@pixcode/pixcode-site-plugin",
    category: "Automation",
    icon: "/plugins/icons/pixcode-site.png",
    tagline: "Turn web projects into deployable site packages.",
    description:
      "Turn web projects into deployable packages that run on cloud Linux with a single start.sh \u2014 static sites, Node servers, and Python apps stage, package, and deploy in one command.",
    does: [
      "Stage and package web projects for deployment",
      "Generate start.sh entrypoints for static, Node, and Python apps",
      "Deploy to cloud Linux and report the live URL",
      "Redeploy updated builds with the same command",
    ],
    prompts: [
      "Deploy this project as a website",
      "Package this Node server with a start.sh entrypoint",
      "Redeploy the site with the latest build",
    ],
    requirements:
      "Enable the PixCode Sites deployment target in the app; the plugin stages and deploys from your workspace.",
    defaultEnabled: true,
  },
  {
    slug: "pixcode-guide",
    name: "PixCode Guide",
    pkg: "@pixcode/pixcode-guide-plugin",
    category: "Automation",
    icon: "/plugins/icons/pixcode-guide.png",
    tagline: "Configuration guides and diagnostics for your setup.",
    description:
      "PixCode configuration guides and diagnostics for plugins, skills, MCP, commands, and hooks. Ask how to configure anything, or have the agent diagnose your current setup.",
    does: [
      "Answer configuration questions with exact steps",
      "Diagnose plugin, skill, MCP, command, and hook issues",
      "Suggest fixes for common setup problems",
    ],
    prompts: [
      "How do I configure MCP servers in PixCode?",
      "Diagnose my current PixCode setup",
      "Why isn't my skill being picked up?",
    ],
    requirements: "None \u2014 enabled by default.",
    defaultEnabled: true,
  },
  {
    slug: "restore-legacy-sessions",
    name: "Restore Legacy Sessions",
    pkg: "@pixcode/restore-legacy-sessions-plugin",
    category: "Automation",
    icon: "/plugins/icons/restore-legacy-sessions.png",
    tagline: "Restore old sessions as PixCode tasks.",
    description:
      "Restore legacy sessions as PixCode tasks and session records: migrate, repair, and restore historical session databases and task event logs from earlier versions.",
    does: [
      "Detect legacy session databases on your machine",
      "Migrate sessions into current PixCode task records",
      "Repair damaged session stores where possible",
    ],
    prompts: [
      "Find legacy sessions on this machine and restore them",
      "Repair the corrupted session store in my workspace",
      "List sessions restored from the old app version",
    ],
    requirements: "Runs locally against session data on your machine \u2014 nothing is uploaded.",
    defaultEnabled: true,
  },
];
