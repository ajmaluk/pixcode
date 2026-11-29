import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  selectV4TaskById,
  startNewV4Draft,
  V4_MAIN_PANE_ID,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_CONVERSATION_SHARE_LOCAL_V1";
const PREVIEW_CASE_MARKER = "E2E_CONVERSATION_SHARE_PREVIEW_V1";
// Each playback fixture matches only once (maxMatches: 1). This use case uses independent markers and does not compete with SHARE18/SHARE25 for recording.
const REJECT_CASE_MARKER = "E2E_CONVERSATION_SHARE_REJECT_V1";
const ARTIFACT_LIMIT_CASE_MARKER = "E2E_CONVERSATION_SHARE_ARTIFACT_LIMIT_V1";
const PREVIEW_CASE_ROOT = join(DEFAULT_WORKSPACE, ".pixcode-e2e", "conversation-share-preview");
// The Chinese file names below are functional preview fixture data.
const PREVIEW_PDF = "晨报_2026-09-08_早会版.pdf";
const PREVIEW_VIDEOS = ["condensed.mp4", "纵横四海_电影解说.mp4", "final_subtitled.mp4"] as const;

async function selectSharePermission(permission: "link-viewer" | "link-editor" | "private") {
  await $('[data-testid="conversation-share-permission-picker"] [role="combobox"]').click();
  await $(`[data-conversation-share-permission="${permission}"]`).click();
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// The validity period option comes from the server range returned by preflight and will not be rendered until the preflight is completed; wait for the selector to appear before operating.
async function selectShareExpiry(ttlMs: number) {
  const picker = await $('[data-testid="conversation-share-expiry-picker"]');
  await picker.waitForDisplayed({ timeout: 60_000 });
  await picker.$('[role="combobox"]').click();
  await $(`[data-conversation-share-ttl="${ttlMs}"]`).click();
}

describe(`${CASE_MARKER}: Desktop local share publishing and import entries`, () => {
  after(async () => {
    await rm(PREVIEW_CASE_ROOT, { recursive: true, force: true });
    await clearAppData();
  });

  it("SHARE18/SHARE-E2E-01 trusted attachment Publish completed rounds and show successful results operation", async function () {
    this.timeout(240_000);
    await prepareV4ConversationE2E();
    await sendV4Prompt(`${CASE_MARKER}: reply with exactly share-local-ready`);
    await waitForV4AssistantMessageContaining("share-local-ready");
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle",
      "Session did not reach a terminal state before sharing",
      90_000,
    );
    await sendV4Prompt(`${CASE_MARKER}: reply with exactly share-local-ready-second`);
    await waitForV4AssistantMessageContaining("share-local-ready-second");
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle",
      "Session did not reach a terminal state before the second share",
      90_000,
    );

    const shareButton = await $("[data-testid=conversation-share-trigger]");
    await shareButton.waitForClickable();
    // Reason for regression: Sharing misuse icon-lg, causing the hot area and background to be larger than the adjacent toolbar button.
    const toolbarGeometry = await browser.execute(() => {
      const measure = (selector: string) => {
        const button = document.querySelector<HTMLElement>(selector)!;
        const rect = button.getBoundingClientRect();
        const icon = button.querySelector("svg")!.getBoundingClientRect();
        return {
          width: rect.width,
          height: rect.height,
          radius: getComputedStyle(button).borderRadius,
          iconWidth: icon.width,
          iconHeight: icon.height,
        };
      };
      return {
        share: measure('[data-testid="conversation-share-trigger"]'),
        terminal: measure('[data-testid="terminal-toggle"]'),
      };
    });
    expect(toolbarGeometry.share).toEqual(toolbarGeometry.terminal);
    await shareButton.click();
    await $("[data-testid=conversation-share-popover]").waitForDisplayed();
    expect(await $("[data-testid=conversation-share-selection-panel]").isExisting()).toBe(false);
    await $("[data-testid=conversation-share-adjust]").click();
    const selectionPanel = await $("[data-testid=conversation-share-selection-panel]");
    await selectionPanel.waitForDisplayed();
    const items = await selectionPanel.$$('[data-conversation-share-selection-item="true"]');
    await items[1]!.$('[role="checkbox"]').click();
    // Reason for repair: After checking, the panel will asynchronously pre-check the shared content ("Checking shared content..."), during which the confirmation button is disabled and
    // pointer-events-none, the click will fall to the outer div and is judged as click intercepted; Windows preflight is slower, you must wait for the button to be available.
    await $("[data-testid=conversation-share-selection-apply]").waitForEnabled({ timeout: 30000 });
    await $("[data-testid=conversation-share-selection-apply]").click();
    await selectionPanel.waitForDisplayed({ reverse: true });
    await selectSharePermission("link-viewer");
    // The default validity period of contract fake is 1 day; select 30 days to prove that the user chooses to actually write the publishing request.
    await selectShareExpiry(THIRTY_DAYS_MS);
    const disclosureScopeTrigger = await $(
      "[data-testid=conversation-share-disclosure-scope-trigger]",
    );
    await disclosureScopeTrigger.waitForClickable();
    await disclosureScopeTrigger.click();
    const disclosureScope = await $("[data-testid=conversation-share-disclosure-scope-content]");
    await disclosureScope.waitForDisplayed();
    expect(await disclosureScope.getText()).toMatch(/检查范围|Review scope/iu);
    await disclosureScopeTrigger.click();
    await browser.waitUntil(async () => !(await disclosureScope.isDisplayed()), {
      timeout: 5_000,
      timeoutMsg: "The popover is still visible after closing the review scope",
    });
    const publishButton = await $("[data-testid=conversation-share-confirm]");
    expect(await publishButton.isEnabled()).toBe(true);
    await publishButton.click();
    const reviewCheckbox = await $("[data-testid=conversation-share-disclosure-checkbox]");
    expect(await reviewCheckbox.isFocused()).toBe(true);
    expect(await $("[data-testid=conversation-share-review-hint]").isExisting()).toBe(false);
    await reviewCheckbox.click();
    await publishButton.waitForClickable();
    await publishButton.click();

    const copyButton = await $(`[data-testid="conversation-share-copy-link"]`);
    await copyButton.waitForDisplayed({ timeout: 120_000 });
    expect(await copyButton.getText()).toMatch(/复制链接|Copy link/iu);
    expect(await $(`[data-testid="conversation-share-open-browser"]`).isExisting()).toBe(true);
    expect((await $$('[data-testid="conversation-share-success-actions"] button')).length).toBe(2);
    expect(await $("[data-testid=conversation-share-selection-panel]").isDisplayed()).toBe(false);
    expect(await $("[data-testid=conversation-share-success-dock]").isDisplayed()).toBe(true);

    const publishedUrl = await $(
      '[data-testid="conversation-share-success-dock"] input',
    ).getValue();
    const publishedTitle = await $('[data-testid="conversation-share-result-title"]').getText();
    // SHARE27: Close the successful pop-up window before switching. Current specifications require a restart to start a new round without reusing old links.
    await $('[data-testid="conversation-share-success-dismiss"]').click();
    await $('[data-testid="conversation-share-popover"]').waitForDisplayed({ reverse: true });
    // B cannot cross-use the results of A, and reopening A cannot clear B's unpublished drafts.
    const sessionA = (
      await waitForV4ConversationState(
        (snapshot) => snapshot.state === "idle",
        "Failed to read Session A share state",
      )
    ).sessionId;
    expect(sessionA).toBeTruthy();
    await startNewV4Draft();
    const sessionBMarker = `${CASE_MARKER}: session-b`;
    await sendV4Prompt(`${sessionBMarker}: reply with exactly share-session-b-ready`);
    await waitForV4AssistantMessageContaining("share-session-b-ready");
    const sessionB = (
      await waitForV4ConversationState(
        (snapshot) => snapshot.state === "idle",
        "Session did not reach a terminal state before sharing Session B",
        90_000,
      )
    ).sessionId;
    expect(sessionB).toBeTruthy();
    expect(sessionB).not.toBe(sessionA);
    expect(await $("[data-testid=conversation-share-success-dock]").isExisting()).toBe(false);
    await (await $("[data-testid=conversation-share-trigger]")).click();
    await $("[data-testid=conversation-share-confirmation-dock]").waitForDisplayed();
    expect(await $("[data-testid=conversation-share-success-dock]").isExisting()).toBe(false);
    await $("[data-testid=conversation-share-trigger]").click();
    await selectV4TaskById(sessionA!);
    await $("[data-testid=conversation-share-trigger]").click();
    await $("[data-testid=conversation-share-confirmation-dock]").waitForDisplayed();
    expect(await $("[data-testid=conversation-share-success-dock]").isExisting()).toBe(false);
    expect(await $("[data-testid=conversation-share-confirmation-dock] input").getValue()).toBe(
      publishedTitle,
    );
    expect(await $("[data-testid=conversation-share-permission-picker]").getText()).toMatch(
      /凭链接查看|Anyone with the link can view|View/iu,
    );
    // The new round of sharing retains the validity period selection as well as permissions.
    await $('[data-testid="conversation-share-expiry-picker"]').waitForDisplayed({
      timeout: 60_000,
    });
    expect(await $('[data-testid="conversation-share-expiry-picker"]').getText()).toMatch(
      /30 天|30 days/iu,
    );
    expect(
      await $("[data-testid=conversation-share-disclosure-checkbox]").getAttribute("aria-checked"),
    ).toBe("false");
    await $("[data-testid=conversation-share-adjust]").click();
    const resetSelection = $("[data-testid=conversation-share-selection-panel]");
    await resetSelection.waitForDisplayed();
    const resetRows = await resetSelection.$$(
      '[data-conversation-share-selection-item="true"] [role="checkbox"]',
    );
    expect(resetRows.length).toBe(2);
    for (const row of resetRows) expect(await row.getAttribute("aria-checked")).toBe("true");
    await $("[data-testid=conversation-share-selection-apply]").click();
    await $("[data-testid=conversation-share-trigger]").click();
    await selectV4TaskById(sessionB!);
    await $("[data-testid=conversation-share-trigger]").click();
    await $("[data-testid=conversation-share-confirmation-dock]").waitForDisplayed();
    expect(await $("[data-testid=conversation-share-success-dock]").isExisting()).toBe(false);
    expect(
      await $("[data-testid=conversation-share-confirmation-dock] input").getValue(),
    ).toContain("session-b");
    await $("[data-testid=conversation-share-trigger]").click();

    const link = new URL(publishedUrl);
    const code = link.pathname.split("/").at(-1)!;
    const preview = await fetch(`${link.origin}/api/v1/shares/${code}/preview`);
    expect(preview.status).toBe(200);
    const { data } = (await preview.json()) as {
      data: { share: { created_at: number; expires_at: number } };
    };
    // The server calculates the expiration time based on confirm time + ttl_ms; a 1-minute clock and execution error is allowed.
    expect(Math.abs(data.share.expires_at - data.share.created_at - THIRTY_DAYS_MS)).toBeLessThan(
      60_000,
    );

    // SHARE-MG02: Setting page sharing management. The publishing request brings the source session, so the sharing of local session A can be jumped;
    // There are two preset shares, "Other device session" and "Old version without source". They cannot be found in the local index and do not display jumps.
    const seed = await fetch(`${link.origin}/api/v1/shares/__e2e/seed-managed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [
          { title: "E2E share from another device", sourceSessionId: "e2e-foreign-session" },
          { title: "E2E legacy share without source" },
        ],
      }),
    });
    expect(seed.status).toBe(200);
    const {
      data: { share_ids: seededShareIds },
    } = (await seed.json()) as { data: { share_ids: [string, string] } };

    // Already logged in but the list request authentication fails: business code 3213 goes to HTTP 400 and does not trigger the Host global login failure process.
    // Used to override signedIn when it is still true. The page must have an exit (retry) and reload after the retry.
    const failNext = await fetch(`${link.origin}/api/v1/shares/__e2e/fail-next-manage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: 400, code: 3213, msg: "e2e auth lost" }),
    });
    expect(failNext.status).toBe(200);

    await $('[data-testid="task-settings-button"]').click();
    await $('[data-testid="settings-section-nav-shares"]').click();
    await $('[data-testid="share-management"][data-state="login_required"]').waitForDisplayed({
      timeout: 30_000,
    });
    await $('[data-testid="share-management-retry"]').click();
    await $('[data-testid="share-management"][data-state="ready"]').waitForDisplayed({
      timeout: 30_000,
    });
    const readRows = () =>
      browser.execute(() =>
        [...document.querySelectorAll<HTMLElement>('[data-testid="share-management-item"]')].map(
          (row) => ({
            id: row.dataset.shareId!,
            title: row.querySelector("h3")?.textContent ?? "",
            status: row.dataset.shareStatus!,
            canOpenConversation: Boolean(
              row.querySelector('[data-testid="share-management-open-conversation"]'),
            ),
          }),
        ),
      );
    // The jump target is parsed asynchronously after the list is loaded; wait for the local shared jump button to appear before reading the entire table.
    await browser
      .waitUntil(
        async () =>
          (await readRows()).some((row) => row.title === publishedTitle && row.canOpenConversation),
        { timeout: 15_000 },
      )
      .catch(async () => {
        throw new Error(
          `Share of the local session did not show a jump-to-conversation action: ${JSON.stringify({
            publishedTitle,
            sessionA,
            rows: await readRows(),
            stored: await (await fetch(`${link.origin}/api/v1/shares/__e2e/managed`)).json(),
          })}`,
        );
      });
    const rows = await readRows();
    const published = rows.find((row) => row.title === publishedTitle)!;
    expect(published.status).toBe("active");
    for (const seededId of seededShareIds) {
      expect(rows.find((row) => row.id === seededId)?.canOpenConversation).toBe(false);
    }
    // Read-only: The settings page does not provide modification of the visible range, import permissions or validity period.
    expect(await $('[data-testid="share-management"] [role="combobox"]').isExisting()).toBe(false);

    const row = (shareId: string) =>
      $(`[data-testid="share-management-item"][data-share-id="${shareId}"]`);
    // During the exit animation of the previous menu, the new menu will be closed immediately as an external click; wait for the old menu to be unloaded before opening it.
    const runMenuAction = async (shareId: string, action: string) => {
      await $('[data-testid="share-management-menu"]').waitForExist({ reverse: true });
      await row(shareId).$('[data-testid="share-management-more"]').click();
      await $(`[data-testid="share-management-${action}"]`).click();
    };
    const confirmDialog = async (kind: "revoke" | "delete") => {
      const dialog = await $(`[data-testid="share-management-confirm"][data-kind="${kind}"]`);
      await dialog.waitForDisplayed();
      await dialog.$('[data-testid="share-management-confirm-action"]').click();
      await dialog.waitForExist({ reverse: true });
    };
    const waitForStatus = (shareId: string, status: "active" | "revoked") =>
      $(
        `[data-testid="share-management-item"][data-share-id="${shareId}"][data-share-status="${status}"]`,
      ).waitForExist({ timeout: 15_000 });

    // Stopping sharing requires confirmation; after stopping, the public preview will return to "Revoked", and it will be accessible again after recovery.
    await runMenuAction(published.id, "revoke");
    await confirmDialog("revoke");
    await waitForStatus(published.id, "revoked");
    expect((await fetch(`${link.origin}/api/v1/shares/${code}/preview`)).status).toBe(410);
    await runMenuAction(published.id, "restore");
    await waitForStatus(published.id, "active");
    expect((await fetch(`${link.origin}/api/v1/shares/${code}/preview`)).status).toBe(200);

    // Deletion requires confirmation; it will be removed from the list after confirmation.
    await runMenuAction(seededShareIds[1], "delete");
    await confirmDialog("delete");
    await row(seededShareIds[1]).waitForExist({ reverse: true });

    // Currently in session B; jump conversation away from settings page and switch to publish source session A.
    await row(published.id).$('[data-testid="share-management-open-conversation"]').click();
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === sessionA,
      "Share management did not switch to the source session after jumping to the conversation",
      30_000,
      V4_MAIN_PANE_ID,
    );
    await $('[data-testid="share-management"]').waitForExist({ reverse: true });
  });

  it("SHARE25: Check the final preview card at the selection stage. PDF sharing, video warning, and text path are not candidates.", async function () {
    this.timeout(180_000);
    await prepareV4ConversationE2E();
    await rm(PREVIEW_CASE_ROOT, { recursive: true, force: true });
    await mkdir(PREVIEW_CASE_ROOT, { recursive: true });
    await writeFile(join(PREVIEW_CASE_ROOT, PREVIEW_PDF), "%PDF-1.4\n");
    for (const video of PREVIEW_VIDEOS) {
      await writeFile(join(PREVIEW_CASE_ROOT, video), "synthetic-video");
    }

    await sendV4Prompt(
      `${PREVIEW_CASE_MARKER}: reply with the prepared preview-card paths and the plain home path.`,
    );
    await waitForV4AssistantMessageContaining(PREVIEW_PDF);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle",
      "Session did not reach a terminal state before sharing the preview card",
      90_000,
    );

    await (await $("[data-testid=conversation-share-trigger]")).click();
    const preflightStatus = await $("[data-testid=conversation-share-selection-preflight-status]");
    await preflightStatus.waitForDisplayed({ timeout: 30_000 });
    await browser.waitUntil(
      async () => (await preflightStatus.getAttribute("aria-busy")) !== "true",
      { timeout: 30_000, timeoutMsg: "Share candidate precheck did not complete" },
    );
    await preflightStatus.click();
    const preflightPopover = await $(
      "[data-testid=conversation-share-selection-preflight-popover]",
    );
    await preflightPopover.waitForDisplayed();
    const preflightText = await preflightPopover.getText();
    for (const video of PREVIEW_VIDEOS) expect(preflightText).toContain(video);
    expect(preflightText).not.toContain(PREVIEW_PDF);
    expect(preflightText).not.toContain("layout-review.md");
    await browser.keys("Escape");
    expect(await $("[data-testid=conversation-share-confirm]").isEnabled()).toBe(true);
    await selectSharePermission("link-viewer");
    await $("[data-testid=conversation-share-disclosure-checkbox]").click();
    await $("[data-testid=conversation-share-confirm]").click();

    const successDock = await $("[data-testid=conversation-share-success-dock]");
    await successDock.waitForDisplayed({ timeout: 120_000 });
    const successWarning = await successDock.$("[data-testid=conversation-share-success-warning]");
    await successWarning.waitForDisplayed();
    await successWarning.$("summary").click();
    const successText = await successDock.getText();
    for (const video of PREVIEW_VIDEOS) expect(successText).toContain(video);
    expect(successText).not.toContain("layout-review.md");
  });

  it("SHARE-E2E-04: When the server rejects product upload, it points out the file and round. The round needs to be canceled before it can be regenerated.", async function () {
    this.timeout(240_000);
    const mockBaseUrl = process.env.PIXCODE_CODING_PLAN_TEAM_MOCK_BASE_URL?.trim();
    expect(mockBaseUrl).toBeTruthy();
    await prepareV4ConversationE2E();
    // The success pop-up window of the previous use case remains in the original session; creating a new draft ensures that this use case starts from a clean session.
    await startNewV4Draft();
    await rm(PREVIEW_CASE_ROOT, { recursive: true, force: true });
    await mkdir(PREVIEW_CASE_ROOT, { recursive: true });
    await writeFile(join(PREVIEW_CASE_ROOT, PREVIEW_PDF), "%PDF-1.4\n");
    for (const video of PREVIEW_VIDEOS) {
      await writeFile(join(PREVIEW_CASE_ROOT, video), "synthetic-video");
    }
    // Leave a round of plain text first: there is still publishable content after canceling the product round, which proves that "cancelling the round" is a feasible repair path.
    await sendV4Prompt(`${REJECT_CASE_MARKER}: reply with exactly share-reject-ready`);
    await waitForV4AssistantMessageContaining("share-reject-ready");
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle",
      "Session did not reach a terminal state before the first-round share",
      90_000,
    );
    await sendV4Prompt(
      `${REJECT_CASE_MARKER}: reply with the prepared preview-card paths and the plain home path.`,
    );
    await waitForV4AssistantMessageContaining(PREVIEW_PDF);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle",
      "Session did not reach a terminal state before sharing the preview card",
      90_000,
    );
    // Simulate server-side content verification to reject PDF: only with rule, artifact_id is filled in by mock for the product uploaded this time.
    const injected = await fetch(`${mockBaseUrl}/api/v1/shares/__e2e/fail-next-upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: 422,
        code: 3208,
        msg: "share artifact type not allowed",
        data: { rule: "pdf_structure_invalid" },
      }),
    });
    expect(injected.status).toBe(200);

    await (await $("[data-testid=conversation-share-trigger]")).click();
    const confirm = await $("[data-testid=conversation-share-confirm]");
    await browser.waitUntil(async () => await confirm.isEnabled(), { timeout: 60_000 });
    await selectSharePermission("link-viewer");
    await $("[data-testid=conversation-share-disclosure-checkbox]").click();
    await confirm.click();

    const errorDetails = await $("[data-testid=conversation-share-error-details]");
    await errorDetails.waitForDisplayed({ timeout: 120_000 });
    const errorText = await errorDetails.getText();
    expect(errorText).toContain(PREVIEW_PDF);
    expect(errorText).toMatch(/已损坏或格式不完整|damaged or incomplete/iu);
    // The public projection rewrites the productTurnId; the round number must be converted back according to the local identity, and "round -th" cannot be displayed.
    expect(errorText).toMatch(/第 2 轮|turn 2/iu);
    // After the server confirms the rejection, retrying as it is will inevitably fail: the button will be grayed out and prompted to adjust first.
    expect(await confirm.isEnabled()).toBe(false);
    expect(await $("[data-testid=conversation-share-confirmation-actions]").getText()).toMatch(
      /取消有问题的轮次|Deselect the turns with issues/iu,
    );

    await errorDetails.$("[data-testid=conversation-share-issue-deselect]").click();
    await errorDetails.waitForExist({ reverse: true, timeout: 10_000 });
    await browser.waitUntil(async () => await confirm.isEnabled(), {
      timeout: 60_000,
      timeoutMsg: "Cannot regenerate the link even after deselecting the problematic turns",
    });
    await $("[data-testid=conversation-share-disclosure-checkbox]").click();
    await confirm.click();
    await $("[data-testid=conversation-share-success-dock]").waitForDisplayed({ timeout: 120_000 });
  });

  it("SHARE-E2E-05: The upper limit of the product quantity is aggregated according to the currently selected round. Cancel the product round to cancel it, and re-check it to reappear.", async function () {
    this.timeout(240_000);
    const mockBaseUrl = process.env.PIXCODE_CODING_PLAN_TEAM_MOCK_BASE_URL?.trim();
    expect(mockBaseUrl).toBeTruthy();
    const setCapabilities = async (overrides: Record<string, number>) => {
      const response = await fetch(`${mockBaseUrl}/api/v1/shares/__e2e/capabilities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(overrides),
      });
      expect(response.status).toBe(200);
    };
    // prepareV4ConversationE2E You have returned to a new draft of the fixture project; no longer click "New Task" in the sidebar: When running this example alone,
    // That will fall into a draft workspace that is not part of the project, the preview file will not be in that workspace, and the PDF will not become a product.
    await prepareV4ConversationE2E();
    await rm(PREVIEW_CASE_ROOT, { recursive: true, force: true });
    await mkdir(PREVIEW_CASE_ROOT, { recursive: true });
    await writeFile(join(PREVIEW_CASE_ROOT, PREVIEW_PDF), "%PDF-1.4\n");
    for (const video of PREVIEW_VIDEOS) {
      await writeFile(join(PREVIEW_CASE_ROOT, video), "synthetic-video");
    }
    await sendV4Prompt(
      `${ARTIFACT_LIMIT_CASE_MARKER}: reply with exactly share-artifact-limit-ready`,
    );
    await waitForV4AssistantMessageContaining("share-artifact-limit-ready");
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle",
      "Session did not reach a terminal state before the first-round share",
      90_000,
    );
    await sendV4Prompt(
      `${ARTIFACT_LIMIT_CASE_MARKER}: reply with the prepared preview-card paths and the plain home path.`,
    );
    await waitForV4AssistantMessageContaining(PREVIEW_PDF);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle",
      "Session did not reach a terminal state before sharing the preview card",
      90_000,
    );

    // The upper limit is set to 0: only the PDF wheel has files that can be uploaded. Selecting all will definitely exceed the limit. Selecting only the plain text wheel will definitely not exceed the limit.
    await setCapabilities({ max_artifact_count: 0 });
    try {
      const countLimitPattern = /产物数量为 1，超过上限 0|has 1 artifacts, above the limit of 0/u;
      const readPreflightPopover = async () => {
        const status = await $("[data-testid=conversation-share-selection-preflight-status]");
        await status.waitForDisplayed({ timeout: 60_000 });
        await status.click();
        const popover = await $("[data-testid=conversation-share-selection-preflight-popover]");
        await popover.waitForDisplayed();
        const text = await popover.getText();
        await browser.keys("Escape");
        await popover.waitForDisplayed({ reverse: true });
        return text;
      };
      const toggleSecondTurn = async () => {
        await $("[data-testid=conversation-share-adjust]").click();
        const panel = await $("[data-testid=conversation-share-selection-panel]");
        await panel.waitForDisplayed();
        const items = await panel.$$('[data-conversation-share-selection-item="true"]');
        expect(items.length).toBe(2);
        await items[1]!.$('[role="checkbox"]').click();
        await $("[data-testid=conversation-share-selection-apply]").click();
        await panel.waitForDisplayed({ reverse: true });
      };

      await (await $("[data-testid=conversation-share-trigger]")).click();
      await $("[data-testid=conversation-share-popover]").waitForDisplayed();
      const confirm = await $("[data-testid=conversation-share-confirm]");
      expect(await readPreflightPopover()).toMatch(countLimitPattern);
      expect(await confirm.isEnabled()).toBe(false);

      // Before fix: The total over-limit items are hung in the cache of each round, canceling the PDF round will not re-preflight, and the plain text round still carries the old over-limit items.
      await toggleSecondTurn();
      await browser.waitUntil(async () => await confirm.isEnabled(), {
        timeout: 15_000,
        timeoutMsg:
          "Generate link is still unavailable after deselecting the turn containing the artifact",
      });
      expect(
        await $("[data-testid=conversation-share-selection-preflight-status]").isExisting(),
      ).toBe(false);

      // Re-check: cache is used in both rounds, and over-limit items must be re-aggregated according to the current selection.
      await toggleSecondTurn();
      await browser.waitUntil(async () => !(await confirm.isEnabled()), {
        timeout: 15_000,
        timeoutMsg:
          "The over-limit block was not restored after reselecting the turn containing the artifact",
      });
      expect(await readPreflightPopover()).toMatch(countLimitPattern);
    } finally {
      await setCapabilities({});
    }
  });

  for (const text of ["file:///workspace/report.pdf", "data:text/plain;base64,YQ=="]) {
    it(`SHARE18/SHARE-E2E-03 URI text passes share preflight: ${text}`, async function () {
      this.timeout(150_000);
      await prepareV4ConversationE2E();
      await sendV4Prompt(`E2E_CONVERSATION_SHARE_URI_V1: reply exactly with ${text}`);
      await waitForV4AssistantMessageContaining(text);
      await waitForV4ConversationState(
        (snapshot) => snapshot.state === "idle",
        "Session did not reach a terminal state before sharing",
        90_000,
      );
      await $('[data-testid="conversation-share-trigger"]').click();
      await $('[data-testid="conversation-share-popover"]').waitForDisplayed();
      const confirm = await $('[data-testid="conversation-share-confirm"]');
      await browser.waitUntil(async () => await confirm.isEnabled(), { timeout: 30_000 });
      await confirm.click();
      expect(await $('[data-testid="conversation-share-disclosure-checkbox"]').isFocused()).toBe(
        true,
      );
    });
  }
});
