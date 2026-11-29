# Sites E2E Example

PixCode Sites End-to-end behavioural contract. CLI Link (Link)Agent I'm sorry. Skill Rotation `pixcode-site`) and panel link (UT Plugin, see [Sites Panel](sites-panel.md)) Share the same mock Sites service-end, state only comes from service-end.

## Scope

| Boundary              | Decision-making                                             | Rationale                                                                              |
| --------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Service               | CI Press `api/openapi.yaml` mock server generated           | Without relying on real FC, OSS And account number                                     |
| Panel Host            | Real Electron MCP Apps host                                 | All panel openings, quarantines, clipboards and approvals are implemented by the host. |
| Remote Workspace      | Only measured CLI Deployment and panel "not supported" hint | Interactive pages only support local workspaces                                        |
| Real service provider | Convergence stage manual validation, not CI                 | Reliance on double deployment and account setup                                        |

## CLI Chain

### SITE-E2E-CLI-01: First deployment

- Setup: Log in, no site; Not in the project. `.pixcode-site.json`.
- Operation: Agent Press Skill Prepare stage and execute `pixcode-site deploy`.
- (a) The assertion that the site was created and the binding document was written; Output goes through successively. Exit code 0.

### SITE-E2E-CLI-02_Other Organiser

- Setup: Sites have been successfully deployed; mock lets the next deployment fail.
- It is asserted that: CLI Exit code 4 with a failure phase;`getSite` It's... `currentDeployment` No change.

### SITE-E2E-CLI-03: Offline and Backline

- It is asserted that:`offline` Post site status is offline;`online` Recovery online; Check rejected sites `online` returns 3612, exit code 3.

### SITE-E2E-CLI-04: Excess

- Setup: mock Usage is `quotaState: exceeded`, createDeployment returns 3605.
- Accusations: exit code 3, error JSON with an excess of cause and a hint of promotion.

### SITE-E2E-CLI-05_Other Organiser

- Claim: Command the endpoint to return 401, CLI Exit code 2 and hint to log in; There are no vouchers in env and logs.

### SITE-E2E-CLI-06: Teleworking area deployment

- Setup: Docker Workspace.
- It is asserted that: CLI Successfully deployed via angent side command endpoint.

## Panel link

### SITE-E2E-PANEL-01: Manually open and list

- Setup: Local work area, already available.
- Operation: Open the panel from the sidebar 'open tab' internal entry 'deploy' (in front of the Auxiliary Dialogue).
- Accusations: the list shows the name, domain name, status and timing of the mock site, with no PV column; No tools to approve bullet windows (read-out resources); Not in the tool list of models `pixcode-site` The tools.

### SITE-E2E-PANEL-02: Progress in deployment

- Setup: an overview of panels parked at sites; CLI Initiating deployment at the same session.
- (a) The assertion that the panel was not automatically opened or switched; The overview shows that deployments are moving forward to access and that new cards are recorded and marked on the current line.

### SITE-E2E-PANEL-03: One deployment and log

- (a) The assertion that the phase follows a log approach;(a) Increase and automatically follow log increments, slide and then suspend the following; The failure to deploy shows the stage of failure and the cause, while showing that the site is still on line.

### SITE-E2E-PANEL-04: name change and corner sign

- Operation: Rename in overview, close the corner sign.
- (a) The assertion that each tool calls for the pop-up host approval, which becomes effective and is updated; This is the first time I have ever heard of a "always allowed" operation.`badgeRemovable: false` Switches are disabled; Mark keeps input and hints when you return 3611.

### SITE-E2E-PANEL-05: Menu Copy

- Operation: Click on the "New Deployment" menu and the "Log" of the overview.
- Claim: Clipboard is `/site-deploy` and `/site-logs <most recent deployment ID>`; The input box does not change, no messages are sent.

### SITE-E2E-PANEL-06: Use

- (a) The assertion that three progress and delay statements are shown on a volume page; Reasons and text tips for the upgrade package are given in excess, and no upgrade jumps are made.

### SITE-E2E-PANEL-07: Status Page

- Claim: Unlogged in, Coding Plan Expiry()`official_auth_plan_required`), 3609, each showing the corresponding status page;(a) A description of the unlogged-on-state capacity and a description of the "deployment to log-in user only" statement, with only one line of tips for the remaining two; Keeps existing data and displays errors when a network error occurs.

### SITE-E2E-PANEL-08: multiple session isolation

- Operation: The panel of Session A stops at a station log, session B opens the panel in the list and switches back and forth.
- The assertion: the two panels keep their pages on each side and switch not to shake hands again.

### SITE-E2E-PANEL-09: Reopen after close

- Operation: Deployment is in progress to close the panel and reopen at a later date.
- (a) The assertion that the deployment was not affected; Show service-level updates after restarting.

### SITE-E2E-PANEL-10: Remote working area

- Advocating: Open in remote session Sites prompts are not supported, and no page is created.

## Platform

CLI And the test of the command endpoint is in macOSWe're going to run, Windows, Linux. Panel on Desktop E2E Validation of deep themes and English in Chinese and Chinese.
