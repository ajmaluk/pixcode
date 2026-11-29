import { describe, expect, it } from "vitest";
import {
  OffPeakLifecycle,
  type OffPeakLifecycleEvent,
  type OffPeakWorkSnapshot,
} from "../src/runtime/off-peak/lifecycle.js";

function fixture() {
  const facts: OffPeakWorkSnapshot = {
    mainRunning: true,
    backgroundRunning: false,
    pendingNotifications: false,
    pendingInputs: false,
  };
  const events: OffPeakLifecycleEvent[] = [];
  const lifecycle = new OffPeakLifecycle({
    executionId: "run-1",
    offPeakTaskId: "task-1",
    ticketId: "ticket-1",
    readWork: () => facts,
    emit: (event) => {
      events.push(event);
    },
  });
  return { facts, events, lifecycle };
}

describe("Free time tickets and the entire task life cycle", () => {
  it("The same ticket exchange receipt can be confirmed idempotently after being lost, and the old ticket will not be released repeatedly or the new ticket in the next round will be overwritten.", () => {
    const { lifecycle, events } = fixture();
    const first = lifecycle.ticketExpired("ticket-1")!;
    expect(lifecycle.replaceTicket(first, "ticket-2")).toBe(true);
    expect(lifecycle.replaceTicket(first, "ticket-2")).toBe(true);
    expect(events.filter((event) => event.type === "ticket_released")).toHaveLength(1);
    const second = lifecycle.ticketExpired("ticket-2")!;
    expect(lifecycle.replaceTicket(second, "ticket-3")).toBe(true);
    expect(lifecycle.replaceTicket(first, "ticket-2")).toBe(false);
  });
  it("The main round ends and waits for the background. It cannot be completed in advance between the final state of the background and the notification of joining the queue.", () => {
    const { facts, events, lifecycle } = fixture();
    facts.backgroundRunning = true;
    facts.mainRunning = false;
    lifecycle.mainEnded("succeeded");
    expect(lifecycle.state).toBe("waiting_background");
    facts.backgroundRunning = false;
    facts.pendingNotifications = true;
    lifecycle.workChanged();
    expect(events.some((event) => event.type === "completed")).toBe(false);
    facts.mainRunning = true;
    facts.pendingNotifications = false;
    lifecycle.workChanged();
    facts.mainRunning = false;
    lifecycle.mainEnded("succeeded");
    lifecycle.workChanged();
    expect(events.filter((event) => event.type === "completed")).toHaveLength(1);
  });

  it("Keep the Bash completion fact when the ticket expires, and allow the model to continue running only when a new ticket arrives", async () => {
    const { facts, events, lifecycle } = fixture();
    facts.mainRunning = false;
    facts.backgroundRunning = true;
    const renewal = lifecycle.ticketExpired("ticket-1");
    expect(lifecycle.ticketExpired("ticket-1")).toBe(renewal);
    expect(events.filter((event) => event.type === "ticket_needed")).toHaveLength(1);
    const waiting = lifecycle.waitForTicket();
    facts.backgroundRunning = false;
    facts.pendingNotifications = true;
    lifecycle.workChanged();
    expect(lifecycle.state).toBe("waiting_ticket");
    expect(lifecycle.replaceTicket(renewal!, "ticket-2")).toBe(true);
    await expect(waiting).resolves.toBe("ticket-2");
    expect(lifecycle.state).toBe("waiting_background");
    expect(events.some((event) => event.type === "completed")).toBe(false);
  });

  it("New tickets that are late will be rejected after the user takes over, and old tickets will be retained before the idle time sub-round is released.", () => {
    const { facts, events, lifecycle } = fixture();
    const child = lifecycle.retainIdleModelRound();
    facts.mainRunning = false;
    facts.backgroundRunning = true;
    lifecycle.takeOver();
    expect(lifecycle.state).toBe("running_user");
    expect(events.some((event) => event.type === "ticket_released")).toBe(false);
    expect(lifecycle.ticketExpired("ticket-1")).toBeUndefined();
    expect(lifecycle.replaceTicket(1, "late-ticket")).toBe(false);
    child.release();
    child.release();
    expect(events.filter((event) => event.type === "ticket_released")).toHaveLength(1);
    expect(events.some((event) => event.type === "completed")).toBe(false);
  });

  it("During the waiting period, user takeover will end the waiting, and old receipts cannot be retrieved and returned.", async () => {
    const { lifecycle } = fixture();
    const child = lifecycle.retainIdleModelRound();
    const renewal = lifecycle.ticketExpired("ticket-1");
    const waiting = lifecycle.waitForTicket();
    lifecycle.takeOver();
    await expect(waiting).rejects.toMatchObject({ code: "off_peak_user_takeover" });
    await expect(lifecycle.waitForTicket()).rejects.toMatchObject({
      code: "off_peak_user_takeover",
    });
    expect(lifecycle.replaceTicket(renewal!, "late-ticket")).toBe(false);
    expect(lifecycle.state).toBe("running_user");
    child.release();
  });

  it("Chat stops retain normal background behavior, and task card cancellation prevents subsequent evocations.", async () => {
    const { facts, lifecycle, events } = fixture();
    facts.mainRunning = false;
    facts.backgroundRunning = true;
    lifecycle.mainEnded("stopped");
    expect(lifecycle.state).toBe("waiting_background");
    lifecycle.ticketExpired("ticket-1");
    const waiting = lifecycle.waitForTicket();
    lifecycle.cancel();
    await expect(waiting).rejects.toMatchObject({ code: "off_peak_cancelled" });
    facts.backgroundRunning = false;
    lifecycle.workChanged();
    expect(lifecycle.state).toBe("cancelled");
    expect(events.filter((event) => event.type === "completed")).toHaveLength(1);
  });

  it("The end of the ticket-holding model round does not mean the completion of the entire project, and the pending input still prevents the closing.", () => {
    const { facts, events, lifecycle } = fixture();
    const round = lifecycle.retainIdleModelRound();
    facts.mainRunning = false;
    facts.pendingInputs = true;
    lifecycle.takeOver();
    round.release();
    expect(events.filter((event) => event.type === "ticket_released")).toHaveLength(1);
    expect(events.some((event) => event.type === "completed")).toBe(false);
    facts.pendingInputs = false;
    lifecycle.mainEnded("succeeded");
    expect(lifecycle.state).toBe("completed");
  });
});
