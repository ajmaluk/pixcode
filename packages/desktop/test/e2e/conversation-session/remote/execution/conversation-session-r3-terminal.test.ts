import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { TID_TERMINAL, TID_TERMINAL_TOGGLE } from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, waitForTestIdByDom } from "#e2e/helpers/desktop-app";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  readHostProcesses,
  readRemoteTabSnapshot,
  runSSHCommand,
  waitForRemoteTab,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { selectV4TaskById } from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_TERMINAL";
const artifactDir = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-terminal");
const run = promisify(execFile);

async function severDesktopSshSessions(container: string): Promise<string> {
  const script = [
    "target_uid=$(id -u dev); killed=''",
    'for d in /proc/[0-9]*; do p=${d#/proc/}; [ "$p" = 1 ] && continue',
    "c=$(tr '\\0' ' ' < \"$d/cmdline\" 2>/dev/null) || continue; case \"$c\" in *sshd*) ;; *) continue;; esac",
    'uid=$(awk \'/^Uid:/ {print $2}\' "$d/status"); [ "$uid" = "$target_uid" ] || continue',
    'parent=$(awk \'{print $4}\' "$d/stat"); kill -9 "$p" 2>/dev/null && killed="$killed $p"',
    '[ "$parent" != 1 ] && kill -9 "$parent" 2>/dev/null && killed="$killed $parent"; done',
    "echo $killed",
  ].join("; ");
  return (await run("docker", ["exec", container, "sh", "-c", script])).stdout.trim();
}

/** Number of remote PTY shells: cwd equals the interactive shells for the given workspace (excluding the test's own exec session). */
async function countRemoteShells(
  config: SSHConnectionConfig,
  workspacePath: string,
): Promise<number> {
  const result = await runSSHCommand(
    config,
    `n=0; for d in /proc/[0-9]*; do c=$(tr "\\0" " " < "$d/cmdline" 2>/dev/null) || continue; case "$c" in *bas[h]*|*zs[h]*|*"/bin/s"[h]*) [ "$(readlink $d/cwd 2>/dev/null)" = "${workspacePath}" ] && n=$((n+1));; esac; done; echo $n`,
  );
  return Number.parseInt(result.stdout.trim() || "0", 10);
}

/** Clicking on the project row only expands the task list; switching active workspace goes to the task row of the workspace (consistent with other R3 use cases). */
async function selectWorkspaceTab(taskId: string): Promise<void> {
  await selectV4TaskById(taskId, 30_000);
}

async function openTerminalAndWaitPrompt(): Promise<void> {
  const open = await browser.execute(
    (terminalTestId) =>
      Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid="${terminalTestId}"] .xterm-rows`),
      ).some((row) => row.offsetParent !== null),
    TID_TERMINAL,
  );
  if (!open) {
    await clickTestIdByDom(TID_TERMINAL_TOGGLE, {
      timeoutMsg: `${CASE_MARKER}: Terminal entry is not clickable`,
    });
  }
  await waitForTestIdByDom(TID_TERMINAL, {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Terminal did not open`,
  });
  // 0911 Fix: original writing method `() => async () => …` returns function object (constant truthy), 45s
  // prompt waits to be short-circuited to pass immediately - PTY starts inputting before it is ready, and all the first batch of keys are lost (swap slow machine
  // The next two times at the same point are FAIL (actual hammer). Changed to a true async condition.
  await browser.waitUntil(
    async () => {
      const text = await terminalText();
      return /[$#]\s*$/.test(text) || /TICK|R3_TERM/u.test(text);
    },
    { timeout: 45_000, timeoutMsg: `${CASE_MARKER}: Remote shell prompt did not appear` },
  );
}

/** Write once through the real text input path of the current window; do not execute the command repeatedly due to echo failure. */
async function typeInTerminal(command: string): Promise<void> {
  const focused = await browser.execute((terminalTestId) => {
    const area = Array.from(
      document.querySelectorAll<HTMLTextAreaElement>(
        `[data-testid="${terminalTestId}"] .xterm-helper-textarea`,
      ),
    ).findLast((item) => item.closest<HTMLElement>(".xterm")?.offsetParent !== null);
    area?.focus();
    return Boolean(area && document.activeElement === area);
  }, TID_TERMINAL);
  expect(focused).toBe(true);
  // The old test is resent in blocks and cleared with backspaces. The input in the video has been truncated and overwritten; a single paste event is processed by xterm's own input, without modifying the system clipboard or directly calling PTY.
  await browser.execute((text) => {
    const input = document.activeElement;
    if (
      !(input instanceof HTMLTextAreaElement) ||
      !input.classList.contains("xterm-helper-textarea")
    )
      throw new Error("Terminal input lost focus");
    const data = new DataTransfer();
    data.setData("text/plain", text);
    input.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }),
    );
  }, command);
  try {
    await browser.waitUntil(async () => (await terminalText()).includes(command), {
      timeout: 8000,
      interval: 200,
      timeoutMsg: `${CASE_MARKER}: Terminal did not fully echo the entered command`,
    });
  } catch (error) {
    await writeFile(
      resolve(artifactDir, "terminal-input-failure.json"),
      JSON.stringify(
        {
          command,
          actual: await terminalText(),
          dom: await browser.execute(
            (terminalTestId) => ({
              active: document.activeElement?.outerHTML,
              rows: Array.from(
                document.querySelectorAll(`[data-testid="${terminalTestId}"] .xterm-rows`),
              ).map((row) => row.outerHTML),
            }),
            TID_TERMINAL,
          ),
        },
        null,
        2,
      ),
    );
    throw error;
  }
  await browser.execute(() => {
    const events: unknown[] = [];
    const listener = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      queueMicrotask(() =>
        events.push({
          type: event.type,
          key: event.key,
          code: event.code,
          keyCode: event.keyCode,
          prevented: event.defaultPrevented,
          target: target?.outerHTML,
          active: document.activeElement?.outerHTML,
          ctrl: event.ctrlKey,
          meta: event.metaKey,
          alt: event.altKey,
          shift: event.shiftKey,
        }),
      );
    };
    document.addEventListener("keydown", listener, true);
    document.addEventListener("keyup", listener, true);
    (window as unknown as { __terminalKeys: { read(): unknown[] } }).__terminalKeys = {
      read() {
        document.removeEventListener("keydown", listener, true);
        document.removeEventListener("keyup", listener, true);
        return events;
      },
    };
  });
  await browser.keys("Enter");
  const keys = await browser.execute(() =>
    (window as unknown as { __terminalKeys: { read(): unknown[] } }).__terminalKeys.read(),
  );
  await writeFile(resolve(artifactDir, "terminal-key-events.json"), JSON.stringify(keys, null, 2));
}

/** The panel may mount xterms of multiple workspaces at the same time (non-active hidden ones); only visible instances are read. */
async function terminalText(): Promise<string> {
  return browser.execute((terminalTestId) => {
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>(`[data-testid="${terminalTestId}"] .xterm-rows`),
    );
    const visible = rows.filter(
      (row) => row.getClientRects().length > 0 && row.offsetParent !== null,
    );
    // Filling the blanks at the end of a DOM line is not a command; fill in the soft line break and then check the complete echo.
    return Array.from((visible.at(-1) ?? rows.at(-1))?.children ?? [])
      .map((row) => (row.textContent ?? "").replace(/\u00a0/g, " ").trimEnd())
      .join("");
  }, TID_TERMINAL);
}

async function waitTerminalIncludes(marker: string, timeout = 60_000): Promise<string> {
  let text = "";
  await browser.waitUntil(
    async () => {
      text = await terminalText();
      return text.includes(marker);
    },
    { timeout, interval: 300, timeoutMsg: `${CASE_MARKER}: Terminal did not show ${marker}` },
  );
  return text;
}

function tickCount(text: string): number {
  return (text.match(/TICK-\d+/gu) ?? []).length;
}

/** The maximum TICK number visible in the viewport; 0 when there is no TICK. */
function maxTick(text: string): number {
  return Math.max(0, ...Array.from(text.matchAll(/TICK-(\d+)/gu), (match) => Number(match[1])));
}

/**
 * Panel collapsed state: When AnimatedTerminalPanel collapses, wrap the Terminal in the aria-hidden container and collapse the ResizablePanel to 0px.
 * DOM Keep it mounted. Only look at the real carrying capacity xterm of Terminal block (including .xterm-rows), all are in the folded state.
 */
async function isTerminalPanelHidden(): Promise<boolean> {
  return browser.execute((terminalTestId) => {
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>(`[data-testid="${terminalTestId}"]`),
    ).filter((section) => section.querySelector(".xterm-rows"));
    if (sections.length === 0) return false;
    return sections.every((section) => {
      if (section.closest('[aria-hidden="true"]')) return true;
      const panel = section.closest<HTMLElement>("[data-panel]");
      return Boolean(panel) && panel!.getBoundingClientRect().height === 0;
    });
  }, TID_TERMINAL);
}

/** Panel forensics: aria-hidden ancestor chain, size/transparency of ResizablePanel, and switch button status. */
async function captureTerminalPanelDiagnostics(): Promise<Record<string, unknown>> {
  return browser.execute(
    (terminalTestId, toggleTestId) => {
      const section = document.querySelector<HTMLElement>(`[data-testid="${terminalTestId}"]`);
      const ariaChain: string[] = [];
      let node: HTMLElement | null = section;
      while (node && ariaChain.length < 12) {
        if (node.hasAttribute("aria-hidden")) {
          ariaChain.push(`${node.tagName.toLowerCase()}:${node.getAttribute("aria-hidden")}`);
        }
        node = node.parentElement;
      }
      const panel =
        section?.closest<HTMLElement>("[data-panel]") ??
        section?.closest<HTMLElement>("[data-panel-id]");
      const toggle = document.querySelector<HTMLButtonElement>(`[data-testid="${toggleTestId}"]`);
      const sectionRect = section?.getBoundingClientRect();
      const sections = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid="${terminalTestId}"]`),
      ).map((item) => {
        const ancestors: string[] = [];
        let cursor = item.parentElement;
        while (cursor && ancestors.length < 4) {
          ancestors.push(
            `${cursor.tagName.toLowerCase()}${cursor.dataset.panel !== undefined ? "[data-panel]" : ""}${cursor.hasAttribute("aria-hidden") ? `[aria-hidden=${cursor.getAttribute("aria-hidden")}]` : ""}`,
          );
          cursor = cursor.parentElement;
        }
        return {
          ancestors,
          hasXtermRows: Boolean(item.querySelector(".xterm-rows")),
          height: Math.round(item.getBoundingClientRect().height),
          panelHeight: Math.round(
            item.closest("[data-panel]")?.getBoundingClientRect().height ?? -1,
          ),
        };
      });
      return {
        ariaChain,
        sections,
        activeElement: document.activeElement?.tagName.toLowerCase() ?? null,
        panel: panel
          ? {
              flexGrow: getComputedStyle(panel).flexGrow,
              height: Math.round(panel.getBoundingClientRect().height),
              opacity: getComputedStyle(panel).opacity,
            }
          : null,
        sectionCount: document.querySelectorAll(`[data-testid="${terminalTestId}"]`).length,
        sectionHeight: sectionRect ? Math.round(sectionRect.height) : null,
        toggleCount: document.querySelectorAll(`[data-testid="${toggleTestId}"]`).length,
        toggleDisabled: toggle?.disabled ?? null,
        toggleSelected: toggle?.className.includes("bg-selected") ?? null,
      };
    },
    TID_TERMINAL,
    TID_TERMINAL_TOGGLE,
  );
}

/** Click the header button of the terminal panel (press aria-label to match Chinese and English copywriting). */
async function clickTerminalButtonByLabel(labels: string[]): Promise<void> {
  const clicked = await browser.execute(
    (terminalTestId, candidates) => {
      const buttons = Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          `[data-testid="${terminalTestId}"] button[aria-label]`,
        ),
      );
      const target = buttons.find((button) =>
        candidates.includes(button.getAttribute("aria-label") ?? ""),
      );
      target?.click();
      return Boolean(target);
    },
    TID_TERMINAL,
    labels,
  );
  if (!clicked)
    throw new Error(`${CASE_MARKER}: Terminal panel did not find button ${labels.join("/")}`);
}

/** Close the currently active terminal tab: the tab trigger content is marked as data-terminal-tab-content, and its parent has data-active. */
async function closeActiveTerminalTab(): Promise<void> {
  const clicked = await browser.execute((terminalTestId) => {
    const contents = Array.from(
      document.querySelectorAll<HTMLElement>(
        `[data-testid="${terminalTestId}"] [data-terminal-tab-content]`,
      ),
    );
    const activeTrigger = contents
      .map((content) => content.parentElement)
      .find((trigger) => trigger?.hasAttribute("data-active"));
    const close = activeTrigger?.querySelector<HTMLButtonElement>("button");
    close?.click();
    return Boolean(close);
  }, TID_TERMINAL);
  if (!clicked)
    throw new Error(`${CASE_MARKER}: Could not find the close button for the active terminal tab`);
}

describe(`${CASE_MARKER}: long remote terminal commands, cross-workspace ownership, reconnect recovery, and close cleanup`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};
  let releaseLongCommand: (() => Promise<unknown>) | undefined;

  after(async () => {
    await releaseLongCommand?.().catch(() => undefined);
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "terminal.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-DEV-03 Terminal A continues to output long commands; the cwd ownership of the terminal switched to B is correct; the output of A is still there after the disconnection is restored; close the terminal and recycle the remote PTY", async function () {
    this.timeout(30 * 60_000);
    const container = process.env.PIXCODE_E2E_SSH_CONTAINER?.trim();
    if (!container) throw new Error(`${CASE_MARKER}: Missing PIXCODE_E2E_SSH_CONTAINER`);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, { tunnelUsername: "tunnel" });
    provider = prepared.provider;
    const [workspaceA, workspaceB] = prepared.config.workspacePaths;
    const releaseFile = `.r3-terminal-${Date.now().toString(36)}.stop`;
    releaseLongCommand = () => runSSHCommand(prepared.config, `: > '${workspaceA}/${releaseFile}'`);
    const shellsBeforeA = await countRemoteShells(prepared.config, workspaceA);
    const shellsBeforeB = await countRemoteShells(prepared.config, workspaceB);

    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    const taskB = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "B",
      provider,
      workspacePath: workspaceB,
    });
    const hosts = await readHostProcesses();

    // A: The command lasts until the use case recycles the PTY, and does not let the fixed 90-second window end before the critical assertion on a slow machine.
    await selectWorkspaceTab(taskA.taskId);
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: workspaceA,
    });
    await openTerminalAndWaitPrompt();
    await typeInTerminal(
      `pwd; i=0; while [ ! -f ${releaseFile} ]; do i=$((i+1)); echo TICK-$i; sleep 1; done; rm -f ${releaseFile}`,
    );
    const aText = await waitTerminalIncludes("TICK-3");
    expect(aText).toContain(workspaceA);
    await browser.waitUntil(
      async () => (await countRemoteShells(prepared.config, workspaceA)) > shellsBeforeA,
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Remote did not show A's PTY shell`,
      },
    );
    facts.shellsA = {
      before: shellsBeforeA,
      during: await countRemoteShells(prepared.config, workspaceA),
    };

    // B: After cutting the tab, the terminal belongs to B (cwd is B), and the output of A is not streamed.
    await selectWorkspaceTab(taskB.taskId);
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskB.identity,
      expectedPath: workspaceB,
    });
    await openTerminalAndWaitPrompt();
    // The panel open state is global, but sessions are isolated by workspaceKey: switching to B should see B's own shell, not A's TICK output.
    await browser.waitUntil(async () => !(await terminalText()).includes("TICK-"), {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Terminal still showed A's output after switching to B`,
    });
    // Separate the tags with quotation marks: only the output after the shell is actually executed can hit, and the input echo cannot pretend to be completed.
    await typeInTerminal('pwd; echo R3_TERM_B_"MARK"');
    const bText = await waitTerminalIncludes("R3_TERM_B_MARK", 20_000);
    expect(bText).toContain("R3_TERM_B_MARK");
    expect(bText).toContain(workspaceB);
    expect(bText).not.toContain("TICK-");
    const shellsDuringB = await countRemoteShells(prepared.config, workspaceB);
    expect(shellsDuringB).toBeGreaterThan(shellsBeforeB);
    facts.shellsB = { before: shellsBeforeB, during: shellsDuringB };

    // Switch back to A: Output continues to accumulate (PTY continues to run on the remote end).
    await selectWorkspaceTab(taskA.taskId);
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: workspaceA,
    });
    await openTerminalAndWaitPrompt();
    const beforeSever = maxTick(await waitTerminalIncludes("TICK-", 30_000));
    let afterSwitch = beforeSever;
    // The number of visible lines will no longer increase after the xterm viewport is full, and the maximum sequence number can still prove that the command continues to run.
    await browser.waitUntil(
      async () => {
        afterSwitch = maxTick(await terminalText());
        return afterSwitch > beforeSever;
      },
      {
        timeout: 20_000,
        timeoutMsg: `${CASE_MARKER}: Output did not keep growing after switching back to A`,
      },
    );
    expect(afterSwitch).toBeGreaterThan(beforeSever);
    facts.ticksAcrossTabSwitch = { beforeSever, afterSwitch };

    // Disconnection recovery: Cut off the SSH session of the Desktop. After automatic replacement, terminal A is still visible and continues/retains the output, and terminal B is not interrupted.
    facts.severed = await severDesktopSshSessions(container);
    await browser.waitUntil(
      async () => {
        const snapshot = await readRemoteTabSnapshot(taskA.identity).catch(() => null);
        return Boolean(
          snapshot?.remoteSessionId && snapshot.remoteSessionId !== taskA.remoteSessionId,
        );
      },
      {
        timeout: 120_000,
        interval: 1000,
        timeoutMsg: `${CASE_MARKER}: Did not automatically switch generation after disconnect`,
      },
    );
    await selectWorkspaceTab(taskA.taskId);
    await openTerminalAndWaitPrompt();
    const recoveredText = await waitTerminalIncludes("TICK-", 60_000);
    expect(recoveredText).not.toContain("R3_TERM_B_MARK");
    facts.terminalAfterRecovery = {
      ticks: tickCount(recoveredText),
      containsDone: recoveredText.includes("R3_TERM_A_DONE"),
      remoteShellsA: await countRemoteShells(prepared.config, workspaceA),
    };
    expect(await readHostProcesses()).toEqual(hosts);

    // Collapse panel: The product contract (Terminal.tsx / AnimatedTerminalPanel.tsx) is "Close the panel and only collapse the UI and keep the session alive.
    // "Only hide but not unmount when collapsing", the remote PTY is not recycled here. 0914 Bugfix: Old assertion requires .xterm-rows to disappear from the DOM,
    // Contrary to the multi-terminal keepalive contract from 2026-05, stable false positives; instead assert that the panel enters the aria-hidden hidden state, PTY is reserved,
    // After expanding again, the output of A is still there.
    const shellsBeforeCollapse = await countRemoteShells(prepared.config, workspaceA);
    const maxTickBeforeCollapse = maxTick(await terminalText());
    await clickTestIdByDom(TID_TERMINAL_TOGGLE, {
      timeoutMsg: `${CASE_MARKER}: Terminal close entry is not clickable`,
    });
    await browser.waitUntil(() => isTerminalPanelHidden(), {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Terminal panel did not collapse`,
    });
    facts.panelCollapsed = await captureTerminalPanelDiagnostics();
    facts.shellsWhileCollapsed = await countRemoteShells(prepared.config, workspaceA);
    expect(facts.shellsWhileCollapsed).toBe(shellsBeforeCollapse);
    await clickTestIdByDom(TID_TERMINAL_TOGGLE, {
      timeoutMsg: `${CASE_MARKER}: Terminal expand entry is not clickable`,
    });
    await browser.waitUntil(async () => !(await isTerminalPanelHidden()), {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Terminal panel did not expand again`,
    });
    // The number of rows in the viewport will change with the height of the panel (xterm is refit after collapsing and then expanding), and the number of visible TICK rows cannot be used to determine keepaliveness;
    // The largest visible TICK sequence number is at the end of the output and is monotonically undecreased. Use it to prove that the same shell is still outputting continuously.
    const reopenedText = await waitTerminalIncludes("TICK-", 30_000);
    facts.maxTickAroundCollapse = {
      before: maxTickBeforeCollapse,
      afterReopen: maxTick(reopenedText),
    };
    expect(maxTick(reopenedText)).toBeGreaterThanOrEqual(maxTickBeforeCollapse);

    // Recycle by terminal contract: close a terminal tab before releasing its PTY. Create a second tab (new PTY) and close it,
    // The remote corresponding shell is recycled; A's first terminal and B are not affected.
    const shellsBeforeNewTab = await countRemoteShells(prepared.config, workspaceA);
    await clickTerminalButtonByLabel(["新建终端", "New terminal"]);
    await browser.waitUntil(
      async () => (await countRemoteShells(prepared.config, workspaceA)) > shellsBeforeNewTab,
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Remote did not show a new PTY shell after creating a terminal tab`,
      },
    );
    await openTerminalAndWaitPrompt();
    facts.shellsWithSecondTab = await countRemoteShells(prepared.config, workspaceA);
    await closeActiveTerminalTab();
    let shellsAfterTabClose = facts.shellsWithSecondTab as number;
    await browser.waitUntil(
      async () => {
        shellsAfterTabClose = await countRemoteShells(prepared.config, workspaceA);
        return shellsAfterTabClose <= shellsBeforeNewTab;
      },
      {
        timeout: 60_000,
        interval: 2000,
        timeoutMsg: `${CASE_MARKER}: Remote PTY was not reclaimed after closing the terminal tab`,
      },
    );
    facts.shellsAfterTabClose = {
      beforeNewTab: shellsBeforeNewTab,
      afterClose: shellsAfterTabClose,
    };
    expect(await waitTerminalIncludes("TICK-", 30_000)).toContain("TICK-");
    facts.shellsB_afterAClose = await countRemoteShells(prepared.config, workspaceB);
    expect(facts.shellsB_afterAClose).toBe(shellsDuringB);
  });
});
