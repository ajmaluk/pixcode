import { clearAppData } from "#e2e/helpers/desktop-app";
import { startConversationModelProviderReplayServer } from "#e2e/helpers/model-provider-replay";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";

const CASE = "conversation-session-streaming-word-reveal";
/** Fragments of each section in the fixture are used to confirm that the completion text is complete. */
const TEXT_FRAGMENTS = [
  "节奏要能看清楚",
  "列表项四",
  "不能落在后面",
  "The burst sentence still spreads out.",
] as const;
/** The tags of each segment in the fixture are used to classify units into segments: slow segment, list segment, fast segment, and burst segment after pause. */
const SEGMENT_MARKERS = ["慢速段", "列表项", "快速段", "突发段"] as const;
const SLOW = 0;
const FAST = 2;
const BURST = 3;
/** Text snippet for the second round of fixtures. */
const SECOND_ROUND_FRAGMENT = "Second round fades in too.";

interface RevealMount {
  text: string;
  tag: string;
  state: string;
  /** Schedule the delay written in --pixcode-reveal-delay. */
  delay: number;
  /** The actual duration of the opacity transition when mounting; -1 when there is no transition. */
  duration: number;
  at: number;
  fading: boolean;
  paragraph: Element | null;
}

interface MarkerMount {
  state: string;
  fading: boolean;
  duration: number;
  /** The text fragment of li when mounting is used to locate the dot of which item. */
  item: string;
}

interface StoredRevealProbe {
  mounts: RevealMount[];
  markerMounts: MarkerMount[];
  settle: { changed: number; inDelay: number; inDelayKept: number; durationKept: number };
  observer: MutationObserver;
  markers: string[];
}

interface SegmentTiming {
  count: number;
  medianDuration: number;
  medianDelay: number;
  maxDelay: number;
}

interface RevealProbeResult {
  /** Newly mounted, number of units marked new (word span and inline code). */
  newUnits: number;
  /** The number of opacity CSSTransitions that are indeed carried after mounting - this is 0 when CSS is not effective. */
  newUnitsWithTransition: number;
  /** Scheduling statistics for each segment, the subscript corresponds to SEGMENT_MARKERS. */
  segments: SegmentTiming[];
  /** A unit that contains Chinese characters but more than one character; it should be empty when splitting Chinese characters by characters. */
  multiCharHanUnits: string[];
  /** Inline code fades in as a unit. */
  inlineCode: { newMounted: number; withTransition: number };
  /** List dots/numbers: color transition on li::marker. */
  markers: { newMounted: number; withTransition: number };
  /** The scheduling of the section where the entire sentence arrives suddenly after the pause. */
  burst: { count: number; monotonic: boolean; spreadMs: number };
  /** When the unit changes from new to settled during the delay period, whether the fade-in is still there and whether the duration remains unchanged. */
  settleDuringDelay: {
    changed: number;
    inDelay: number;
    inDelayKept: number;
    durationKept: number;
  };
  sample: { text: string; delay: number; duration: number } | null;
  /** Newly mounted units with settled: appear directly without fading in. */
  settledMounts: { text: string; paragraph: string }[];
  /** The status and location of each dot when it is mounted. */
  markerItems: { state: string; item: string; fading: boolean }[];
}

/**
 * SWR01 emerge word by word/word by word.
 *
 * This use case focuses on the link that is most likely to fail quietly and cannot be found by static inspection:
 * 1. Whether the rehype plug-in actually enters the pipeline and outputs the unit, and will it be stripped off by rehype-sanitize;
 * 2. "The unit is generated but does not consume any CSS rules" - This is how the built-in animation of Streamdown failed in the first place.
 *    Therefore, it is asserted that the opacity CSSTransition exists after mounting, not that the element exists;
 * 3. Progress is recorded in blocks: subsequent paragraphs must fade in from the first unit and cannot be swallowed up by the progress of the previous paragraph;
 * 4. Chinese is divided by characters; inline code fades in as a unit; list dots (li::marker) fade in following the first character;
 * 5. Only the lag is scaled according to the arrival speed: the lag of the fast segment is significantly lower than the upper limit of 250ms; the fade-in duration of the fast and slow segments is both 300ms;
 * 6. When the entire sentence arrives suddenly after a pause, the schedule spreads out the entire sentence, and the delay increases monotonically instead of starting at the same time;
 * 7. When the unit becomes settled during the delay period and the inline delay is removed, the scheduled fade-in will not be canceled and the duration will remain unchanged.
 *
 * The streaming window is very narrow and polling will leak, so the probe hangs on the MutationObserver before sending.
 * Only newly mounted nodes and attribute changes from new → settled are counted.
 */
describe("SWR01 streaming word reveal", () => {
  let replay: Awaited<ReturnType<typeof startConversationModelProviderReplayServer>>;

  before(async function () {
    this.timeout(240000);
    replay = await startConversationModelProviderReplayServer(CASE);
    await clearAppData();
    await prepareV4ConversationE2E();
  });

  after(async () => {
    await replay?.stop();
  });

  it("Adjust the rhythm according to the arrival speed, fade in word by word, spread out suddenly, inline code and list dots fade in simultaneously, and there is no residue in the completed state", async function () {
    this.timeout(120000);
    await browser.execute(
      (markers: string[]) => {
        const mounts: RevealMount[] = [];
        const markerMounts: MarkerMount[] = [];
        const byElement = new WeakMap<Element, RevealMount>();
        const settle = { changed: 0, inDelay: 0, inDelayKept: 0, durationKept: 0 };
        // getAnimations will force a style calculation; when @starting-style is in effect, the transition (including the delay phase) can be obtained here.
        const opacityTransition = (el: Element) =>
          el
            .getAnimations()
            .find(
              (animation): animation is CSSTransition =>
                animation instanceof CSSTransition && animation.transitionProperty === "opacity",
            );
        const markerTransition = (el: Element) =>
          el
            .getAnimations({ subtree: true })
            .find(
              (animation): animation is CSSTransition =>
                animation instanceof CSSTransition &&
                animation.transitionProperty === "color" &&
                (animation.effect as KeyframeEffect | null)?.pseudoElement === "::marker",
            );
        const durationOf = (transition: CSSTransition | undefined) => {
          const duration = transition?.effect?.getTiming().duration;
          return typeof duration === "number" ? duration : -1;
        };
        const inspectUnit = (el: HTMLElement) => {
          const state = el.getAttribute("data-pixcode-reveal") ?? "";
          const delay = Number.parseFloat(el.style.getPropertyValue("--pixcode-reveal-delay"));
          const transition = state === "new" ? opacityTransition(el) : undefined;
          const mount: RevealMount = {
            text: el.textContent ?? "",
            tag: el.tagName.toLowerCase(),
            state,
            delay: Number.isFinite(delay) ? delay : 0,
            duration: durationOf(transition),
            at: performance.now(),
            fading: transition !== undefined,
            paragraph: el.closest("p, li"),
          };
          mounts.push(mount);
          byElement.set(el, mount);
        };
        const inspectMarker = (el: HTMLElement) => {
          const state = el.getAttribute("data-pixcode-reveal-marker") ?? "";
          const transition = state === "new" ? markerTransition(el) : undefined;
          markerMounts.push({
            state,
            fading: transition !== undefined,
            duration: durationOf(transition),
            item: (el.textContent ?? "").slice(0, 12),
          });
        };
        const observer = new MutationObserver((records) => {
          for (const record of records) {
            if (record.type === "attributes") {
              const target = record.target as HTMLElement;
              if (record.oldValue !== "new") continue;
              if (target.getAttribute("data-pixcode-reveal") !== "settled") continue;
              const mount = byElement.get(target);
              if (!mount) continue;
              settle.changed += 1;
              if (performance.now() - mount.at < mount.delay) {
                settle.inDelay += 1;
                const kept = opacityTransition(target);
                if (kept) {
                  settle.inDelayKept += 1;
                  if (Math.abs(durationOf(kept) - mount.duration) < 0.5) settle.durationKept += 1;
                }
              }
              continue;
            }
            for (const node of record.addedNodes) {
              if (!(node instanceof HTMLElement)) continue;
              if (node.hasAttribute("data-pixcode-reveal")) inspectUnit(node);
              if (node.hasAttribute("data-pixcode-reveal-marker")) inspectMarker(node);
              node.querySelectorAll<HTMLElement>("[data-pixcode-reveal]").forEach(inspectUnit);
              node
                .querySelectorAll<HTMLElement>("[data-pixcode-reveal-marker]")
                .forEach(inspectMarker);
            }
          }
        });
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["data-pixcode-reveal"],
          attributeOldValue: true,
        });
        const probe: StoredRevealProbe = { mounts, markerMounts, settle, observer, markers };
        (window as unknown as { __revealProbe: StoredRevealProbe }).__revealProbe = probe;
      },
      [...SEGMENT_MARKERS],
    );

    await sendV4Prompt(
      "E2E_WORD_REVEAL: Output several mixed Chinese/English paragraphs with different rhythms to verify word-by-word reveal.",
    );
    await waitForV4AssistantMessageContaining(TEXT_FRAGMENTS[3]);
    // After the completion state switches to static, the plug-in exits the pipeline and all units disappear; this is used as a signal for the end of streaming.
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            document.querySelectorAll("[data-pixcode-reveal], [data-pixcode-reveal-marker]")
              .length === 0,
        ),
      { timeout: 30000, timeoutMsg: "Word-by-word reveal units remained in the completed state" },
    );

    const probe = await browser.execute((burstIndex: number): RevealProbeResult => {
      const stored = (window as unknown as { __revealProbe: StoredRevealProbe }).__revealProbe;
      stored.observer.disconnect();
      const median = (values: number[]) => {
        if (values.length === 0) return -1;
        const sorted = [...values].sort((left, right) => left - right);
        return sorted[Math.floor(sorted.length / 2)] ?? -1;
      };
      // After the state reconstruction is completed, the old paragraph has been separated from the document, but its textContent is still the last frame of the stream and can be used to return to the paragraph.
      const segmentIndex = (mount: RevealMount) => {
        const text = mount.paragraph?.textContent ?? "";
        return stored.markers.findIndex((marker) => text.includes(marker));
      };
      const fresh = stored.mounts.filter((mount) => mount.state === "new");
      const han = /\p{Script=Han}/u;
      const code = fresh.filter((mount) => mount.tag === "code");
      const markers = stored.markerMounts.filter((mount) => mount.state === "new");
      const segments = stored.markers.map((_, index) => {
        const units = fresh.filter((mount) => segmentIndex(mount) === index);
        const delays = units.map((mount) => mount.delay);
        return {
          count: units.length,
          medianDuration: median(units.map((mount) => mount.duration)),
          medianDelay: median(delays),
          maxDelay: delays.length > 0 ? Math.max(...delays) : -1,
        };
      });
      const burstDelays = fresh
        .filter((mount) => segmentIndex(mount) === burstIndex)
        .map((mount) => mount.delay);
      const first = fresh[0];
      return {
        newUnits: fresh.length,
        newUnitsWithTransition: fresh.filter((mount) => mount.fading).length,
        segments,
        multiCharHanUnits: fresh
          .filter(
            (mount) =>
              mount.tag === "span" && han.test(mount.text) && Array.from(mount.text).length > 1,
          )
          .map((mount) => mount.text),
        inlineCode: {
          newMounted: code.length,
          withTransition: code.filter((mount) => mount.fading).length,
        },
        markers: {
          newMounted: markers.length,
          withTransition: markers.filter((mount) => mount.fading).length,
        },
        burst: {
          count: burstDelays.length,
          monotonic: burstDelays.every(
            (delay, index) => index === 0 || delay >= (burstDelays[index - 1] ?? delay),
          ),
          spreadMs: burstDelays.length > 0 ? (burstDelays.at(-1) ?? 0) - (burstDelays[0] ?? 0) : 0,
        },
        settleDuringDelay: { ...stored.settle },
        sample: first ? { text: first.text, delay: first.delay, duration: first.duration } : null,
        settledMounts: stored.mounts
          .filter((mount) => mount.state === "settled")
          .slice(0, 40)
          .map((mount) => ({
            text: mount.text,
            paragraph: (mount.paragraph?.textContent ?? "").slice(0, 16),
          })),
        markerItems: stored.markerMounts.map((mount) => ({
          state: mount.state,
          item: mount.item,
          fading: mount.fading,
        })),
      };
    }, BURST);

    console.log("[SWR01] reveal probe:", JSON.stringify(probe));

    expect(probe.newUnits).toBeGreaterThan(0);
    // The unit is present but the transition is not, which is the original appearance of "CSS has no rules for consumption", and it must be stopped here.
    expect(probe.newUnitsWithTransition).toBeGreaterThanOrEqual(Math.ceil(probe.newUnits * 0.9));
    // Each paragraph must have a new unit fade in: subsequent paragraphs cannot be swallowed up by the progress of the previous paragraph.
    for (const segment of probe.segments) expect(segment.count).toBeGreaterThan(0);
    expect(probe.multiCharHanUnits).toEqual([]);
    expect(probe.inlineCode.newMounted).toBeGreaterThan(0);
    expect(probe.inlineCode.withTransition).toBeGreaterThan(0);
    // The fixture has two unordered and two ordered list items, and each dot/serial number must have a color transition.
    expect(probe.markers.newMounted).toBeGreaterThanOrEqual(4);
    expect(probe.markers.withTransition).toBe(probe.markers.newMounted);

    // Only the lag scales according to the arrival speed: the lag in the fast segment is significantly lower than the 250ms upper limit (it will always be at the upper limit when the parameters are fixed).
    // The fade-in duration is fixed at 300ms, and the fast and slow segments are the same: it was once shortened to 120ms according to the speed, and each word has only 2–3 frames of gradient, and there seems to be no animation.
    const slow = probe.segments[SLOW];
    const fast = probe.segments[FAST];
    expect(slow?.medianDuration ?? -1).toBeGreaterThanOrEqual(290);
    expect(fast?.medianDuration ?? -1).toBeGreaterThanOrEqual(290);
    expect(fast?.medianDelay ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(150);
    for (const segment of probe.segments) expect(segment.maxDelay).toBeLessThanOrEqual(255);

    // Burst sentences should be spread out: delays increase monotonically and spread out, rather than jumping all at once.
    expect(probe.burst.count).toBeGreaterThanOrEqual(10);
    expect(probe.burst.monotonic).toBe(true);
    expect(probe.burst.spreadMs).toBeGreaterThanOrEqual(40);

    // The unit that becomes settled during the delay period must still be faded in, and its duration must not change.
    expect(probe.settleDuringDelay.inDelay).toBeGreaterThan(0);
    expect(probe.settleDuringDelay.inDelayKept).toBe(probe.settleDuringDelay.inDelay);
    expect(probe.settleDuringDelay.durationKept).toBe(probe.settleDuringDelay.inDelayKept);

    const text = await browser.execute(() =>
      Array.from(document.querySelectorAll<HTMLElement>(".group\\/assistant-row"))
        .map((row) => row.innerText)
        .join("\n"),
    );
    for (const fragment of TEXT_FRAGMENTS) expect(text).toContain(fragment);
  });

  /*
   * Regression: Streamdown's processor cache generates a key based on the name of the rehype plug-in function, which is shared by the entire App.
   * The plug-in instances were originally called streamingRevealRehypePlugin. The second streaming message hit the cache and the first message was obtained.
   * The plug-in instance and its final state (incremental=false), all words are treated as settled directly.
   * The previous use case only covered the first message after the app was launched, so here we ask the second round in the same session.
   */
  it("The second round of replies in the same conversation also fades in verbatim.", async function () {
    this.timeout(120000);
    await browser.execute(() => {
      // settledLater: The number of times the mounted unit changes from new to settled in subsequent frames, indicating that the progress of this message is advancing.
      const counts = { fresh: 0, fading: 0, settled: 0, settledLater: 0 };
      const inspect = (el: HTMLElement) => {
        const state = el.getAttribute("data-pixcode-reveal");
        if (state === "settled") {
          counts.settled += 1;
          return;
        }
        if (state !== "new") return;
        counts.fresh += 1;
        const fading = el
          .getAnimations()
          .some(
            (animation) =>
              animation instanceof CSSTransition && animation.transitionProperty === "opacity",
          );
        if (fading) counts.fading += 1;
      };
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          if (record.type === "attributes") {
            const target = record.target as HTMLElement;
            if (
              record.oldValue === "new" &&
              target.getAttribute("data-pixcode-reveal") === "settled"
            )
              counts.settledLater += 1;
            continue;
          }
          for (const node of record.addedNodes) {
            if (!(node instanceof HTMLElement)) continue;
            if (node.hasAttribute("data-pixcode-reveal")) inspect(node);
            node.querySelectorAll<HTMLElement>("[data-pixcode-reveal]").forEach(inspect);
          }
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-pixcode-reveal"],
        attributeOldValue: true,
      });
      (
        window as unknown as {
          __secondRoundProbe: { counts: typeof counts; observer: MutationObserver };
        }
      ).__secondRoundProbe = { counts, observer };
    });

    await sendV4Prompt(
      "E2E_SECOND_ROUND_REVEAL: Output another paragraph to verify that the second round also fades in word by word.",
    );
    await waitForV4AssistantMessageContaining(SECOND_ROUND_FRAGMENT);
    await browser.waitUntil(
      () => browser.execute(() => document.querySelectorAll("[data-pixcode-reveal]").length === 0),
      {
        timeout: 30000,
        timeoutMsg: "Word-by-word reveal units remained in the second round's completed state",
      },
    );

    const counts = await browser.execute(() => {
      const stored = (
        window as unknown as {
          __secondRoundProbe: {
            counts: { fresh: number; fading: number; settled: number; settledLater: number };
            observer: MutationObserver;
          };
        }
      ).__secondRoundProbe;
      stored.observer.disconnect();
      return stored.counts;
    });
    console.log("[SWR01] second round probe:", JSON.stringify(counts));

    // The fixture has about 40 units, and the second round also has to be faded in verbatim.
    expect(counts.fresh).toBeGreaterThanOrEqual(20);
    expect(counts.fading).toBeGreaterThanOrEqual(Math.ceil(counts.fresh * 0.9));
    // The second round's own progress must be advanced: mounted units become settled in subsequent frames. When sharing the plugin instance of the first message,
    // The progress of the second round is written into the state of the first message and will never be submitted. The entire segment is added every frame, and the count is 0;
    // If the first message ends with incremental=false, the second round will all be mounted with settled without any animation.
    expect(counts.settledLater).toBeGreaterThanOrEqual(Math.ceil(counts.fresh * 0.5));
  });
});
