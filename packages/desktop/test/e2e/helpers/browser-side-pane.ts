/**
 * Common E2E operations for the right panel Browser tab.
 *
 * Extraction reason: The use case of closing notifications across workspaces needs to be combined with `browser-tab-close-idempotent.test.ts`
 * Completely consistent opening of tabs/reading of tabs/waiting for convergence actions, the two copies of the implementation will appear once they drift.
 * False signal of "one spec is green and the other is red".
 */

export async function openFirstBrowserTab(): Promise<void> {
  if (await clickOpenTabBrowserItem()) {
    await waitForTabCount(1);
    return;
  }

  await ensureSidePaneEntryVisible();
  if (await clickOpenTabBrowserItem()) {
    await waitForTabCount(1);
    return;
  }
  await requestAdditionalBrowserTab();
  await waitForTabCount(1);
}

export async function clickCloseButton(tabId: string): Promise<void> {
  const clicked = await browser.execute((targetTabId) => {
    const trigger = document.querySelector<HTMLElement>(`[data-side-pane-tab-id="${targetTabId}"]`);
    // Only the close button in the tab is a native button, and the outer container is a div, so the activation area will not be accidentally clicked.
    const closeButton = trigger?.querySelector<HTMLButtonElement>("button");
    if (!closeButton) return false;
    closeButton.click();
    return true;
  }, tabId);
  if (!clicked) throw new Error(`Could not find the close button for Browser tab ${tabId}`);
}

export async function ensureSidePaneEntryVisible(): Promise<void> {
  await browser.waitUntil(
    async () => {
      const visible = await browser.execute(() =>
        Boolean(
          document.querySelector(
            '[data-side-pane-open-tab-item="browser"], [data-side-pane-add-trigger]',
          ),
        ),
      );
      if (visible) return true;
      // It shares the real workspace shortcut (macOS ⌥⌘B, Windows/Linux Ctrl+Alt+B) with the product shortcut key, and is compatible with both the initial collapsed state and the expanded state.
      await browser.execute(() => {
        const mac = navigator.platform.startsWith("Mac");
        window.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "b",
            code: "KeyB",
            altKey: true,
            metaKey: mac,
            ctrlKey: !mac,
            bubbles: true,
            cancelable: true,
          }),
        );
      });
      return false;
    },
    {
      interval: 500,
      timeout: 15000,
      timeoutMsg: "No Open Tab or add trigger appeared after switching the side pane",
    },
  );
}

export function clickOpenTabBrowserItem(): Promise<boolean> {
  return browser.execute(() => {
    const button = document.querySelector<HTMLButtonElement>(
      '[data-side-pane-open-tab-item="browser"]',
    );
    if (!button) return false;
    button.click();
    return true;
  });
}

export async function requestAdditionalBrowserTab(): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const trigger = document.querySelector<HTMLElement>("[data-side-pane-add-trigger]");
        if (!trigger) return false;
        trigger.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            button: 0,
            pointerId: 1,
            pointerType: "mouse",
          }),
        );
        trigger.click();
        return true;
      }),
    { timeout: 10000, timeoutMsg: "No add trigger found while creating a Browser tab" },
  );
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const item = document.querySelector<HTMLElement>(
          '[data-state="active"] [data-side-pane-open-tab-item="browser"]',
        );
        if (!item) return false;
        item.click();
        return true;
      }),
    { timeout: 10000, timeoutMsg: "The menu item did not appear while creating a Browser tab" },
  );
}

export function readBrowserTabIds(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-side-pane-tab-id^="browser:"]')).map(
      (element) => element.dataset.sidePaneTabId ?? "",
    ),
  );
}

export function countBrowserTabs(): Promise<number> {
  return browser.execute(
    () => document.querySelectorAll<HTMLElement>('[data-side-pane-tab-id^="browser:"]').length,
  );
}

export async function waitForTabCount(expectedCount: number, timeout = 10000): Promise<void> {
  try {
    await browser.waitUntil(async () => (await countBrowserTabs()) === expectedCount, {
      timeout,
      timeoutMsg: `Browser logical tab count did not reach ${expectedCount}`,
    });
  } catch (error) {
    // timeoutMsg is a template string that is evaluated when waitUntil is called. The observed value during polling cannot be read (the old writing method is always the initial value).
    // After the timeout, read the real number once more so that the failure information has diagnostic value.
    throw new Error(
      `Browser logical tab count did not reach ${expectedCount}; last observed ${await countBrowserTabs()}`,
      { cause: error },
    );
  }
}
