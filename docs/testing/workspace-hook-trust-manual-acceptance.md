# Workspace Hook Trust - manual acceptance

> Current caliber: Workspace Hook has only two mandated results: Untrusted / Lasting Trust. Normal Tool Permissions `Allow once` Not relevant to this function.

## 1. Receiving and inspection objectives

- Untrusted workspace Hook default is not executed and does not block normal conversations.
- `set up → hook → workspace` , untrusted rows only display a Trust button to the left of the rightmost configuration switch.
- Click the successful button to disappear; Do not show the status badge " Configure enabled/ trusted/ needs to be audited/ will run ".
- Configure switches to only control whether or not to enable, trust buttons to create only the exact user Trust.
- The skipping SessionStart is not the next message to run in the current desk.
- Close settings, timeout or disconnect not to create Trust; Declares that changes re-shows trust.

## 2. Preparation and commencement

Use Node 24:

```bash
nvm use 24
pnpm --dir apps/pixcode-cli/packages/cli build:desktop-agent
node scripts/create-workspace-hook-trust-uat-fixture.mjs
```

The last order will output a new temporary workspace, such as:

```text
/private/tmp/pixcode-workspace-hook-trust-uat-XXXXXX
```

Record the path and start the Desktop:

```bash
pnpm dev:desktop:test
```

The fixture consists of two SessionStart Hook and one UserPromptSubmit Hook. True execution will only add to the files below JSON, does not perform hazardous operations:

```text
<workspace>/.workspace-hook-trust-uat/executions.jsonl
```

Check that fixture is not drifted before the start of each round:

```bash
node scripts/create-workspace-hook-trust-uat-fixture.mjs --verify "<workspace>"
```

## 3. UAT-01: Default rejection with inside line entrance

1. Add this workspace to Desktop, create a new task, send `reply with ok`.
2. Confirms that the dialogue is properly completed, that there are Hook icons and unread points on the right side of the command selection, and that banners are no longer displayed above.
3. Click on the icon to confirm that unread points have disappeared and that the float displays the original description and " go to verify "; Esc / External Click to close, icon to reopen. Click "Go to Audit" to enter `set up → hook → workspace`.
4. Check every untrusted Hook.

It is anticipated that:

- Exemplation marker does not exist, or does not have a record of this Hook.
- The most right order of each untrusted line is `trust` → `Configuration switches`.
- There is no independent audit panel on the page and no batch Trust/Allow once/Keep blocked operation.
- The page does not have a badge such as " Configure Enabled/ Trusted/ Need to Verify/ Will Run".

## 4. UAT-02: Disconnect status also trusts

1. Closes one of the Hook configuration switches.
2. Confirms that the line still displays "trust".
3. Click Trust.

It is anticipated that:

- The line 'trust 'button disappears after success.
- Configure switches to keep off, trusting actions will not be automatically enabled for Hook.
- Other untrusted rows still display their " trust " buttons.

## 5. UAT-03: line by line of trust and future events

1. Click Trust on a sessionStart Hook.
2. Stay at the desk, send another prompt.
3. Click Trust on UserPromptSubmit Hook to send another program.
4. Create a new task, and let the new natural SessionStart happen.

See the execution evidence:

```bash
test -f "<workspace>/.workspace-hook-trust-uat/executions.jsonl" \
  && tail -n 20 "<workspace>/.workspace-hook-trust-uat/executions.jsonl"
```

It is anticipated that:

- The session Start, which was previously jumped in the desktop, is not filled with trust.
- Trusted UserPromptSubmit can be run at the next natural submission of prompt.
- Trusted and enabled SessionStart can be used in new task/session , and then you can run the sessionStart.
- Trust in each line only affects the line; Other untrusted buttons do not disappear together.

## 6. UAT-04: Endurance and change of digest

1. Close and restart Desktop, open the same workspace.
2. Confirms that the unchanged declaration still does not show confidence and that Hook is enabled to run on a natural event.
3. Modifys one of the Hook command parameters or the watcher, saves the configuration and re-enters the current workspace.

It is anticipated that:

- Restart not clear the paperist Trust.
- The semantic change statement generates a new digest, re-shows the "trust" and maintains the fail closed.
- The unchanged statement continues to hit the original Trust.

## 7. UAT-05: No decision to withdraw

1. Use a new fixture to trigger the status of the audit.
2. Open settings and close settings directly, without clicking Trust.
3. Optional: Waiting for a check to bind over time or to disconnect with a cell phone.
4. Reenter Hooks Settings.

It is anticipated that:

- Close, timeout, breakup does not produce Trust record.
- Untrusted rows still display "trust", Hook will still not run.
- Mobile restoration only restores the current state of authority and does not create temporary authorizations.

## 8. Feedback on failures

Record the following information:

- Branch SHA, operating systems, Desktop/Web (b) Entry points;
- Workspace path and specific Hook line;
- The actual button/switch status;
- `executions.jsonl` Content;
- `~/.pixcode/cli/log` The session is the corresponding log clip (do not attach sensitive command content).

See the automated verification scope. [`workspace-hook-trust-persistent-only.md`](../specs/workspace-hook-trust-persistent-only.md).
