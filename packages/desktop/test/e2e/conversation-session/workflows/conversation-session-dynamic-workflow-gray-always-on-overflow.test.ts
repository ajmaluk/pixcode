import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4PermissionDialog,
} from "#e2e/helpers/v4-conversation";
import { getLatestUpstreamToolResultByToolCallId } from "#e2e/helpers/conversation-session-network";

// Timeline overflow and parallel structure (docs/dynamic-workflow/presentation.md "Drawing the timeline": "Rails and
// arcs" "Stream rails" "Past six participants" "Overflow: the ledge"; "The timeline model" "The run
// pane" "The spine"):
// Six stages, wider than session columns. "Spread out" nine sub-agents in parallel, six of which are typed ask, only reply text without submitting, after one round of expediting
// The run engine determines failure (the script catches and runs continues); "output" and "digestion" are two future segments connected by channels.
// The assembly line makes the two stations become a flow track; "drafting" and "review" cycle through two rounds, review → drafting is an arc; and finally "finishing".
//
// The file name contains `gray-always-on`: configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// case-local Playback only determines model calling; compilation, confirmation window,run The engine, subagent session, pipeline and completion notification go through the product link.
// Two operating states are suspended using controlled flow: the second question of the producer and the first question of the digester are suspended at the same time (both stations are running, and the flow is flowing);
// Reviewer hangs second round (loop second round, shot centered running station). Release after the assertion is completed, without delaying the timing.
const RUN_NAME = "E2E check pipeline";
const STATION_NAMES = ["Fan out", "Produce", "Digest", "Draft", "Review", "Wrap up"];
const CHECKERS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => `Checker ${n}`);
const FAILED_CHECKERS = CHECKERS.slice(3);

let runId = "";

interface TimelineSnapshot {
  digest: { x: number; y: number; width: number; height: number; expanded: string | null };
  runStatus: string | null;
  stations: Array<{ text: string; title: string; status: string; folded: boolean }>;
  rails: Array<{
    from: string;
    to: string;
    kind: string | null;
    ink: string | null;
    chevrons: string | null;
    flowing: number;
  }>;
  arcs: Array<{ from: string; to: string; ink: string | null; stream: boolean }>;
  roster: {
    flag: string | null;
    pills: Array<{ name: string; status: string }>;
    more: { count: string | null; text: string; failed: string | null; faces: number } | null;
  } | null;
  ledges: Record<
    "left" | "right",
    { lamps: Array<{ index: number; label: string }>; more: string | null } | null
  >;
  scroller: { scrollLeft: number; clientWidth: number; scrollWidth: number } | null;
  scrollbar: { trackWidth: number; thumbWidth: number } | null;
}

/** Read out all the status to be asserted on this run card timeline at one time (enter the entire error report in case of failure to facilitate comparison with screenshots). */
async function readTimeline(id: string): Promise<TimelineSnapshot | null> {
  return browser.execute((runIdArg: string) => {
    const digest = document.querySelector<HTMLElement>(
      `[data-workflow-run-digest="true"][data-workflow-run-id="${runIdArg}"]`,
    );
    if (digest === null) return null;
    const all = (selector: string, root: ParentNode = digest) =>
      Array.from(root.querySelectorAll<HTMLElement>(selector));
    const rect = digest.getBoundingClientRect();
    const firstPills = digest.querySelector<HTMLElement>('[data-testid="workflow-timeline-pills"]');
    const moreRow = firstPills?.querySelector<HTMLElement>(
      '[data-testid="workflow-roster-more-row"]',
    );
    const ledge = (side: "left" | "right") => {
      const root = digest.querySelector<HTMLElement>(
        `[data-testid="workflow-timeline-ledge-${side}"]`,
      );
      if (root === null) return null;
      return {
        lamps: all('[data-testid="workflow-timeline-ledge-lamp"]', root).map((lamp) => ({
          index: Number(lamp.getAttribute("data-station-index")),
          label: lamp.getAttribute("aria-label") ?? "",
        })),
        more:
          root.querySelector('[data-testid="workflow-timeline-ledge-more"]')?.textContent ?? null,
      };
    };
    const scroller = digest.querySelector<HTMLElement>(
      '[data-testid="workflow-timeline-scroller"]',
    );
    const track = digest.querySelector<HTMLElement>('[data-testid="workflow-timeline-scrollbar"]');
    const thumb = track?.querySelector<HTMLElement>(
      '[data-testid="workflow-timeline-scrollbar-thumb"]',
    );
    return {
      digest: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        expanded: digest.getAttribute("data-expanded"),
      },
      runStatus: digest.getAttribute("data-workflow-run-status"),
      stations: all('[data-testid="workflow-timeline-station"]').map((station) => ({
        text: station.textContent ?? "",
        title:
          station
            .querySelector('[data-testid="workflow-timeline-station-head"]')
            ?.getAttribute("title") ?? "",
        status: station.getAttribute("data-station-status") ?? "",
        folded: station.getAttribute("data-station-folded") === "true",
      })),
      rails: all('[data-testid="workflow-timeline-rail"]').map((rail) => {
        const chevrons = rail.querySelector('[data-testid="workflow-stream-chevrons"]');
        return {
          from: rail.getAttribute("data-rail-from") ?? "",
          to: rail.getAttribute("data-rail-to") ?? "",
          kind: rail.getAttribute("data-rail-kind"),
          ink: rail.getAttribute("data-rail-ink"),
          chevrons: chevrons?.getAttribute("data-stream-ink") ?? null,
          flowing: chevrons?.querySelectorAll(".wf-stream-flow").length ?? 0,
        };
      }),
      arcs: all('[data-testid="workflow-timeline-arc"]').map((arc) => ({
        from: arc.getAttribute("data-arc-from") ?? "",
        to: arc.getAttribute("data-arc-to") ?? "",
        ink: arc.getAttribute("data-arc-ink"),
        stream: arc.getAttribute("data-arc-stream") === "true",
      })),
      roster:
        firstPills === null || firstPills === undefined
          ? null
          : {
              flag: firstPills.getAttribute("data-station-roster"),
              pills: all('[data-testid="workflow-agent-pill"]', firstPills).map((pill) => ({
                name: (pill.textContent ?? "").trim(),
                status: pill.getAttribute("data-agent-status") ?? "",
              })),
              more:
                moreRow === null || moreRow === undefined
                  ? null
                  : {
                      count: moreRow.getAttribute("data-more-count"),
                      text: moreRow.textContent ?? "",
                      failed:
                        moreRow.querySelector('[data-testid="workflow-more-failed"]')
                          ?.textContent ?? null,
                      faces:
                        moreRow.querySelector('[data-testid="workflow-more-deck"]')
                          ?.childElementCount ?? 0,
                    },
            },
      ledges: { left: ledge("left"), right: ledge("right") },
      scroller:
        scroller === null
          ? null
          : {
              scrollLeft: scroller.scrollLeft,
              clientWidth: scroller.clientWidth,
              scrollWidth: scroller.scrollWidth,
            },
      scrollbar:
        track === null || thumb === null || thumb === undefined
          ? null
          : {
              trackWidth: track.getBoundingClientRect().width,
              thumbWidth: thumb.getBoundingClientRect().width,
            },
    };
  }, id);
}

/** Poll the timeline until the condition is met; write the last snapshot to the log after timeout. */
async function waitForTimeline(
  predicate: (snapshot: TimelineSnapshot) => boolean,
  message: string,
  timeout = 120000,
): Promise<TimelineSnapshot> {
  let last: TimelineSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        last = await readTimeline(runId);
        return last !== null && predicate(last);
      },
      { timeout, interval: 250, timeoutMsg: message },
    );
  } catch (error) {
    // The timeout error of wdio is reported in the timer, and replacing message will not bring in the report: the snapshot is written to the log, and the original error is thrown away.
    console.log(`${message}\nlast timeline snapshot: ${JSON.stringify(last)}`);
    throw error;
  }
  return last!;
}

function railOf(snapshot: TimelineSnapshot, from: number, to: number) {
  return snapshot.rails.find((rail) => rail.from === String(from) && rail.to === String(to));
}

function arcOf(snapshot: TimelineSnapshot, from: number, to: number) {
  return snapshot.arcs.find((arc) => arc.from === String(from) && arc.to === String(to));
}

/** Each lamp on the eaves: the label is "Station Name·Status", and the corresponding station content is collapsed. */
function expectLedgeConsistent(snapshot: TimelineSnapshot, side: "left" | "right") {
  const ledge = snapshot.ledges[side]!;
  for (const lamp of ledge.lamps) {
    expect(lamp.label).toBe(
      `${STATION_NAMES[lamp.index]} · ${statusWord(snapshot.stations[lamp.index]!.status)}`,
    );
    expect(snapshot.stations[lamp.index]!.folded).toBe(true);
  }
  // Up to three lights, the rest are stored in `+n` (presentation.md "Overflow: the ledge"). Stands folded from this side of the eaves: from this side
  // Count from the edge to the first open station.
  const ordered = side === "left" ? snapshot.stations : [...snapshot.stations].reverse();
  const open = ordered.findIndex((station) => !station.folded);
  const foldedOnSide = open === -1 ? ordered.length : open;
  expect(ledge.lamps.length).toBe(Math.min(3, foldedOnSide));
  if (foldedOnSide > 3) expect(ledge.more).toBe(`+${foldedOnSide - 3}`);
  else expect(ledge.more).toBeNull();
}

function statusWord(status: string): string {
  return (
    { done: "已完成", failed: "已失败", running: "运行中", pending: "待开始" }[status] ?? status
  );
}

describe("Dynamic Workflow · Timeline Overflow, Roster and Parallel Structure", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('DWV-01 Nine people at one station folded into five pinned failure pills and added "4 more ✕ 1"; there is a flowing track between production and digestion; click "Also" to open the side panel and drop to this station, where all nine people are listed', async function () {
    this.timeout(300000);
    await sendV4Prompt(
      "E2E_DWV_START use a workflow to check nine items, digest the entries through the pipeline, and finalize after two rounds of drafting and review.",
    );
    await waitForV4PermissionDialog();
    await approveV4Permission();

    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwv_create"))?.isError === false,
      { timeout: 60000, timeoutMsg: "CreateWorkflow did not execute successfully" },
    );
    const toolResult = await getLatestUpstreamToolResultByToolCallId("toolu_dwv_create");
    const launched = /started in the background with ID: (\S+?)\./.exec(toolResult?.content ?? "");
    expect(launched).not.toBeNull();
    runId = launched![1]!;

    // Hanging at the first place: The second question of the producer and the first question of the digester are both hung, and both stations are running.
    const live = await waitForTimeline(
      (snapshot) =>
        snapshot.stations.length === 6 &&
        snapshot.stations[1]?.status === "running" &&
        snapshot.stations[2]?.status === "running" &&
        railOf(snapshot, 1, 2)?.ink === "march" &&
        (snapshot.roster?.more?.failed ?? null) !== null,
      "Produce / Digest did not enter the running state at the same time, or Spread did not fold into the roster",
    );
    expect(live.runStatus).toBe("running");
    expect(
      await $(
        `[data-workflow-run-digest="true"][data-workflow-run-id="${runId}"] [data-testid="workflow-card-name"]`,
      ).getText(),
    ).toBe(RUN_NAME);
    expect(live.stations.map((station) => station.text)).toEqual(
      STATION_NAMES.map((name) => expect.stringContaining(name)),
    );

    // Roster (presentation.md "Past six participants"): The settled station fails first, and then in the order of participants;
    // Six fails, five pinned, the sixth loser and three finishers are hidden in "4 more", red ✕ 1 only counts the failed ones hidden.
    expect(live.roster!.flag).toBe("true");
    expect(live.roster!.pills).toHaveLength(5);
    for (const pill of live.roster!.pills) {
      expect(pill.status).toBe("failed");
      expect(FAILED_CHECKERS).toContain(pill.name);
    }
    expect(live.roster!.more).toEqual({
      count: "4",
      text: expect.stringContaining("还有 4 个"),
      failed: "1",
      faces: 3,
    });
    // The lights of the station are folded according to the folding rules: all settlements and any failures are failed (the script catch does not change the ending of the node).
    expect(live.stations[0]!.status).toBe("failed");

    // Stream rails (presentation.md "Stream rails"): Output → Digestion replaces ordinary rails, with three chevrons running at both ends.
    // The warning colors light up in sequence; no end of the return arc has been visited yet, so it is faint.
    const stream = railOf(live, 1, 2)!;
    expect(stream.kind).toBe("stream");
    expect(stream.chevrons).toBe("march");
    expect(stream.flowing).toBe(3);
    expect(railOf(live, 0, 1)?.kind).toBeNull();
    expect(arcOf(live, 4, 3)).toEqual({ from: "4", to: "3", ink: "faint", stream: false });

    // Click "4 more": open the run side panel, drop to "spread", open the door, only the four people who have not been pinned are listed in the list, grouped by failure and completion.
    await $(
      `[data-workflow-run-digest="true"][data-workflow-run-id="${runId}"] [data-testid="workflow-roster-more-row"]`,
    ).click();
    const section = await $(
      '[data-testid="workflow-run-phases"] [data-testid="workflow-run-phase"][data-phase-open="true"]:has([data-testid="workflow-roster-more-row"][data-door="open"])',
    );
    await section.waitForExist({ timeout: 30000 });
    expect(await section.$('[data-testid="workflow-run-phase-toggle"]').getText()).toContain(
      "Fan out",
    );
    const door = await section.$('[data-testid="workflow-roster-more-row"]');
    expect(await door.getAttribute("aria-expanded")).toBe("true");
    expect(await door.getAttribute("data-more-count")).toBe("4");
    const roll = await section.$('[data-testid="workflow-roster-roll"]');
    await roll.waitForExist({ timeout: 10000 });
    const pane = await browser.execute(() => {
      const root = document.querySelector(
        '[data-testid="workflow-run-phase"][data-phase-open="true"]:has([data-testid="workflow-roster-roll"])',
      );
      const names = (scope: string) =>
        Array.from(
          root?.querySelectorAll<HTMLElement>(`${scope} [data-testid="workflow-agent-pill"]`) ?? [],
        ).map((pill) => ({
          text: pill.textContent ?? "",
          status: pill.getAttribute("data-agent-status") ?? "",
        }));
      return {
        pins: names('[data-testid="workflow-roster-pins"]'),
        roll: names('[data-testid="workflow-roster-roll"]'),
        groups: Array.from(
          root?.querySelectorAll<HTMLElement>('[data-testid="workflow-roll-heading"]') ?? [],
        ).map((heading) => ({
          group: heading.getAttribute("data-roll-group"),
          // The number of people and words are divided into two spans (number of people in bold), and there is no space between textContent: remove the space and compare.
          text: (heading.textContent ?? "").replace(/\s+/g, ""),
        })),
      };
    });
    expect(pane.groups).toEqual([
      { group: "failed", text: "1个已失败" },
      { group: "done", text: "3个已完成" },
    ]);
    expect(pane.pins).toHaveLength(5);
    expect(pane.roll.map((pill) => pill.status)).toEqual(["failed", "done", "done", "done"]);
    // The four people on the pinned five plus list are exactly nine inspectors, each appearing once.
    const listed = [...pane.pins, ...pane.roll].map(
      (pill) => CHECKERS.find((name) => pill.text.includes(name)) ?? pill.text,
    );
    expect([...listed].sort()).toEqual([...CHECKERS].sort());

    await releaseControlledReplay("dwv-produce-2");
    await releaseControlledReplay("dwv-digest-1");
  });

  it('DWV-02 The second round of the cycle: the arc becomes solid, the drafting station is written "⟳ 2", the camera is centered on the running station, the previous station folds up the left eaves and has a scroll bar; the light on the eaves rolls back, and the card stays in place', async function () {
    this.timeout(300000);
    // The second hang: the reviewer hangs for the second time, and the "review" (subscript 4) is running.
    const held = await waitForTimeline(
      (snapshot) =>
        snapshot.stations[4]?.status === "running" &&
        snapshot.stations[3]?.title === "Draft · 已到访 2 次" &&
        arcOf(snapshot, 4, 3)?.ink === "strong" &&
        snapshot.ledges.left !== null &&
        snapshot.scroller !== null &&
        // The camera scrolling is animated: the light closest to the content in the snapshot halfway through may have been folded into "+n" after settling, and the lower part cannot be clicked.
        // So wait for the camera to fall to the center position (presentation.md "Camera") of the running station (subscript 4).
        Math.abs(
          snapshot.scroller.scrollLeft - (4 * 192 - (snapshot.scroller.clientWidth - 168) / 2),
        ) <= 1,
      "Review did not enter the second running round, or the camera did not land on the running station and fold earlier stations to the left eave",
    );

    // Arc return (presentation.md "Rails and arcs" "Ink"): The source site is visited and the target site has reached the second round, that is, strong;
    // The station on the loop writes the round number, and the title of the station header says "Visited 2 times."
    expect(arcOf(held, 4, 3)).toEqual({ from: "4", to: "3", ink: "strong", stream: false });
    expect(held.stations[3]!.title).toBe("Draft · 已到访 2 次");
    // Both ends of the flow track have ended: there are items in the past, but not at this moment, which are strong and no longer flowing.
    expect(railOf(held, 1, 2)).toEqual(
      expect.objectContaining({ kind: "stream", ink: "strong", chevrons: "strong", flowing: 0 }),
    );

    // Eaves (presentation.md "Overflow: the ledge"): The station where the lamp rolls out of the viewport is folded to the left eaves. The lamps on the eaves correspond to the folded stations one by one.
    const scroller = held.scroller!;
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    expectLedgeConsistent(held, "left");
    expect(held.stations[4]!.folded).toBe(false);
    // Scrollbar: Thumb length = viewport² / content, at least 24px.
    expect(held.scrollbar).not.toBeNull();
    const thumb = Math.max(24, scroller.clientWidth ** 2 / scroller.scrollWidth);
    expect(Math.abs(held.scrollbar!.thumbWidth - thumb)).toBeLessThanOrEqual(1.5);

    // The light on the eaves that is closest to the content: the camera brings that station back into view. The timeline rolls by itself, the position and size of the cards remain unchanged, and they are not folded.
    const target = held.ledges.left!.lamps.at(-1)!.index;
    // The landing point of the lens: that station is centered (presentation.md "Camera", `index × 192 − (clientWidth − 168) / 2`, sandwiched between 0).
    const landing = Math.max(0, target * 192 - (scroller.clientWidth - 168) / 2);
    await $(
      `[data-workflow-run-digest="true"][data-workflow-run-id="${runId}"] [data-testid="workflow-timeline-ledge-lamp"][data-station-index="${target}"]`,
    ).click();
    const moved = await waitForTimeline(
      (snapshot) =>
        snapshot.scroller !== null &&
        Math.abs(snapshot.scroller.scrollLeft - landing) <= 1 &&
        snapshot.stations[target]?.folded === false &&
        !(snapshot.ledges.left?.lamps ?? []).some((lamp) => lamp.index === target),
      `after clicking the lamp on the eave, "${STATION_NAMES[target]}" did not scroll back into view`,
      30000,
    );
    expect(moved.digest).toEqual(held.digest);
    if (moved.ledges.left !== null) expectLedgeConsistent(moved, "left");
    if (moved.ledges.right !== null) expectLedgeConsistent(moved, "right");

    await releaseControlledReplay("dwv-review-2");
    await waitForTimeline(
      (snapshot) => snapshot.runStatus === "completed",
      "the run did not reach the completed state",
    );
    await waitForV4AssistantMessageContaining("E2E_DWV_DONE", 120000);
  });
});
