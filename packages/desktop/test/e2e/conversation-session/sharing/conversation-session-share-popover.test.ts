import { setCurrentElectronRendererContentSize } from "#e2e/helpers/desktop-app";
import { ensureUpstreamProviderForE2E, selectUpstreamModel } from "#e2e/helpers/upstream-provider";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

// SHARE34: The real Desktop entrance is linked with Composer/selector; public links are not published through test avatars.
describe("E2E_SHARE_POPOVER: Share floating window range confirmation", () => {
  it("Cancel rollback, confirm to take effect, share settings do not replace the input area", async function () {
    this.timeout(180_000);
    // The new isolated HOME will display the first boot; it will be closed according to user operations to avoid misjudgment of the boot page as a workspace loading failure.
    await browser.waitUntil(
      async () =>
        (await $("[data-testid=onboarding-page]").isDisplayed()) ||
        (await $("[data-testid^=v4-session-pane]").isExisting()),
      { timeout: 30_000 },
    );
    if (await $("[data-testid=onboarding-page]").isDisplayed()) await browser.keys("Escape");
    // Sharing only requires two rounds of playback to be completed; the current default model does not have the high gear forced by the old helper.
    await ensureUpstreamProviderForE2E({ skipToolbarSelection: true });
    await prepareV4ConversationE2E({ skipProvider: true });
    await selectUpstreamModel();
    // After the sidebar takes up the width, the container is still larger than the old threshold, but the two floating layers have obscured the positioning button.
    await setCurrentElectronRendererContentSize(1024, 768);
    for (const suffix of ["one", "two"]) {
      await sendV4Prompt(`E2E_SHARE_POPOVER_${suffix}: reply exactly share-popover-${suffix}`);
      await waitForV4AssistantMessageContaining(`share-popover-${suffix}`);
      await waitForV4ConversationState(
        (state) => state.state === "idle",
        "Waiting for a completed turn",
      );
    }
    const trigger = await $("[data-testid=conversation-share-trigger]");
    await trigger.waitForClickable();
    await trigger.click();
    const popover = await $("[data-testid=conversation-share-popover]");
    await popover.waitForDisplayed();
    await $("[data-testid=conversation-share-adjust]").click();
    const panel = await $("[data-testid=conversation-share-selection-panel]");
    await panel.waitForDisplayed();
    const checkbox = await panel.$('[data-conversation-share-selection-item] [role="checkbox"]');
    const all = await panel.$('[data-testid="conversation-share-selection-all"]');
    expect(await all.getAttribute("aria-checked")).toBe("true");
    await all.click();
    expect(await all.getAttribute("aria-checked")).toBe("false");
    expect(await $("[data-testid=conversation-share-selection-apply]").isEnabled()).toBe(false);
    await checkbox.click();
    expect(await all.getAttribute("aria-checked")).toBe("mixed");
    await all.click();
    expect(await all.getAttribute("aria-checked")).toBe("true");

    await panel.$('[data-testid="conversation-share-selection-toggle"]').click();
    expect(await checkbox.getAttribute("data-state")).toBe("unchecked");
    const beforeLocate = await browser.execute(() => {
      const timeline = document.querySelector<HTMLElement>('[data-testid="v4-timeline"]')!;
      return timeline.scrollTop;
    });
    expect(beforeLocate).toBeGreaterThan(100);
    await panel.$('[data-testid="conversation-share-selection-locate"]').click();
    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const timeline = document.querySelector<HTMLElement>('[data-testid="v4-timeline"]')!;
          const target = [...timeline.querySelectorAll<HTMLElement>("[data-row-id]")].find((row) =>
            row.textContent?.includes("E2E_SHARE_POPOVER_one"),
          );
          if (!target) return false;
          const top = target.getBoundingClientRect().top - timeline.getBoundingClientRect().top;
          return top >= -1 && top < 50;
        }),
      {
        timeoutMsg:
          "After standalone positioning, the first user message should align to the top of the body viewport",
      },
    );
    expect(
      await browser.execute(
        () => document.querySelector<HTMLElement>('[data-testid="v4-timeline"]')!.scrollTop,
      ),
    ).toBeLessThan(beforeLocate);

    expect(await checkbox.getAttribute("data-state")).toBe("unchecked");
    await browser.waitUntil(
      async () =>
        (await $("[data-testid=conversation-share-adjust]").getAttribute("aria-busy")) === "false",
      { timeoutMsg: "Waiting for the share scope precheck to complete" },
    );
    expect(await $("[data-testid=conversation-share-range-summary]").getText()).toContain("2");
    // After the preflight is completed, the validity range declared by the server is displayed, and the server default value is selected by default (contract fake is 1 day).
    const expiryPicker = await $('[data-testid="conversation-share-expiry-picker"]');
    await expiryPicker.waitForDisplayed();
    // The Chinese alternative below matches the zh-CN locale resource.
    expect(await expiryPicker.getText()).toMatch(/1 天|1 day/iu);
    await $("[data-testid=conversation-share-selection-cancel]").click();
    await panel.waitForDisplayed({ reverse: true });
    await $("[data-testid=conversation-share-adjust]").click();
    await panel.waitForDisplayed();
    expect(
      await panel
        .$('[data-conversation-share-selection-item] [role="checkbox"]')
        .getAttribute("data-state"),
    ).toBe("checked");
    await panel.$('[data-conversation-share-selection-item] [role="checkbox"]').click();
    await $("[data-testid=conversation-share-selection-apply]").waitForClickable();
    await $("[data-testid=conversation-share-selection-apply]").click();
    await panel.waitForDisplayed({ reverse: true });
    await browser.waitUntil(
      async () =>
        (await $("[data-testid=conversation-share-adjust]").getAttribute("aria-busy")) === "false",
      { timeoutMsg: "Waiting for the share scope precheck to complete" },
    );
    expect(await $("[data-testid=conversation-share-range-summary]").getText()).toContain("1");
    await browser.keys("Escape");
    await popover.waitForDisplayed({ reverse: true });
    await trigger.click();
    await popover.waitForDisplayed();
    await browser.waitUntil(
      async () =>
        (await $("[data-testid=conversation-share-adjust]").getAttribute("aria-busy")) === "false",
      { timeoutMsg: "Waiting for the share scope precheck to complete" },
    );
    expect(await $("[data-testid=conversation-share-range-summary]").getText()).toContain("1");
  });
});
