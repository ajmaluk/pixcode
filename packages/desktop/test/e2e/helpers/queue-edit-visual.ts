export interface QueueEditVisualSample {
  at: number;
  visible: boolean;
  sameNode: boolean;
  pending: boolean;
  locked: boolean;
  opacity: number | null;
  top: number | null;
  composerText: string;
}

declare global {
  interface Window {
    __queueEditVisualProbe?: {
      finish(): Promise<QueueEditVisualSample[]>;
    };
  }
}

/**
 * Sampling in real pages (docs/ui/chat-message-queue.md B09g); used for both Desktop execute and mobile Web evaluate,
 * The product status is not modified. Track the target row by queueItemId, and record the two stages of locking (pending) and local occupancy (locked).
 */
export function startQueueEditVisualProbe(queueItemId: string): void {
  const queue = document.querySelector('[data-testid="v4-queue"]');
  if (!queue) throw new Error("Single queue-item visual sampling is missing the queue");
  const pane = queue.closest("[data-session-id]");
  const samples: QueueEditVisualSample[] = [];
  let started = false;
  let stopped = false;
  let frame = 0;
  const sample = () => {
    if (!started || stopped) return;
    const current = pane?.querySelector('[data-testid="v4-queue"]');
    const row = current?.querySelector<HTMLElement>(`[data-queue-item-id="${queueItemId}"]`);
    const value: QueueEditVisualSample = {
      at: performance.now(),
      visible: Boolean(current),
      sameNode: current === queue,
      pending: row?.dataset.editPending === "true",
      locked: row?.dataset.editLocked === "true",
      opacity: row ? Number(getComputedStyle(row).opacity) : null,
      top: current?.getBoundingClientRect().top ?? null,
      composerText: pane?.querySelector('[data-testid="v4-composer-input"]')?.textContent ?? "",
    };
    // Only store state changes and React commits shorter than one frame to avoid pure polling missing the rollback between ACK and projection.
    const previous = samples.at(-1);
    if (
      !previous ||
      Object.keys(value).some(
        (key) =>
          key !== "at" &&
          value[key as keyof QueueEditVisualSample] !==
            previous[key as keyof QueueEditVisualSample],
      )
    )
      samples.push(value);
  };
  const tick = () => {
    sample();
    if (!stopped) frame = requestAnimationFrame(tick);
  };
  const click = (event: Event) => {
    const target = event.target instanceof Element ? event.target.closest("button") : null;
    if (started || target?.dataset.testid !== `v4-queue-item-edit-${queueItemId}`) return;
    started = true;
    sample();
    frame = requestAnimationFrame(tick);
  };
  const observer = new MutationObserver(sample);
  observer.observe(pane ?? document.body, { subtree: true, childList: true, attributes: true });
  document.addEventListener("click", click, true);
  window.__queueEditVisualProbe = {
    async finish() {
      // Wait for the settled state to be actually drawn; do not rely on fixed sleep to cover up intermediate frames.
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
      sample();
      stopped = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("click", click, true);
      delete window.__queueEditVisualProbe;
      return samples;
    },
  };
}

export function finishQueueEditVisualProbe(): Promise<QueueEditVisualSample[]> {
  if (!window.__queueEditVisualProbe) throw new Error("Missing queue visual sampling");
  return window.__queueEditVisualProbe.finish();
}

/**
 * Flashless assertion for freeze editing (docs/ui/chat-message-queue.md):
 * 1. The queue panel is visible throughout the entire process without re-hanging, and the target row is not removed;
 * 2. Locking → The local occupancy will not return to the normal row (neither pending nor locked will light up again and the operation button will be exposed);
 * 3. Do not go back after the placeholder appears;
 * 4. The composer text only switches once (original draft → loading content) and does not return to the original draft;
 * 5. The queue position can change at most once due to composer loading, and will no longer jump after that.
 */
export function expectQueueFreezeEditWithoutFlash(
  samples: QueueEditVisualSample[],
  expected: { initialComposerText: string; loadedText: string },
): void {
  expect(samples.length).toBeGreaterThan(1);
  for (const sample of samples) {
    expect(sample.visible).toBe(true);
    expect(sample.sameNode).toBe(true);
    expect(sample.opacity).not.toBeNull();
  }
  const engagedAt = samples.findIndex((sample) => sample.pending || sample.locked);
  const lockedAt = samples.findIndex((sample) => sample.locked);
  expect(engagedAt).toBeGreaterThan(0);
  expect(lockedAt).toBeGreaterThanOrEqual(engagedAt);
  // Reason for repair: lock ACK may be earlier than editLock projection; if it returns to the normal row in the middle, the user will see a brightness and button flash.
  for (const sample of samples.slice(engagedAt)) {
    expect(sample.pending || sample.locked).toBe(true);
  }
  expect(samples.slice(lockedAt).every((sample) => sample.locked)).toBe(true);
  const normalize = (text: string) => text.replace(/\s+/gu, "");
  const loaded = normalize(expected.loadedText);
  const initial = normalize(expected.initialComposerText);
  const loadedAt = samples.findIndex((sample) => normalize(sample.composerText) === loaded);
  expect(loadedAt).toBeGreaterThanOrEqual(0);
  for (const sample of samples.slice(0, loadedAt)) {
    expect(normalize(sample.composerText)).toBe(initial);
  }
  for (const sample of samples.slice(loadedAt)) {
    expect(normalize(sample.composerText)).toBe(loaded);
  }
  const tops = samples.map((sample) => Math.round(sample.top!));
  const topChanges = tops.filter(
    (top, index) => index > 0 && Math.abs(top - tops[index - 1]!) >= 1,
  );
  expect(topChanges.length).toBeLessThanOrEqual(1);
}
