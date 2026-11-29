import type {
  OffPeakControlParams,
  OffPeakControlResult,
  OffPeakLifecycleNotification,
  OffPeakOutcome,
} from "@pixcode/shared";

type RequestAuth = Extract<OffPeakControlParams, { action: "replace_ticket" }>["requestAuth"];
interface TicketDelivery {
  control: Extract<OffPeakControlParams, { action: "replace_ticket" }>;
  previousTicketId: string;
  inFlight?: Promise<void>;
}
interface Registration {
  offPeakTaskId: string;
  executionId: string;
  sessionId: string;
  ticketId: string;
  control(input: OffPeakControlParams): Promise<OffPeakControlResult>;
  complete(outcome: OffPeakOutcome): Promise<void>;
  disposed?(): void;
}
interface ResidentExecution extends Registration {
  ready: Promise<void>;
  admit(): void;
  discarded: boolean;
  userOwned: boolean;
  terminal: boolean;
  renewalId?: number;
  ticketDelivery?: TicketDelivery;
  completedWritten: boolean;
  releasedTickets: Set<string>;
}

/** Host is only associated with resident execution and ticket requests; the background work list and completion judgment are still uniquely maintained by the CLI. */
export class OffPeakResidentExecutions {
  private readonly runs = new Map<string, ResidentExecution>();

  constructor(
    private readonly deps: {
      renew(taskId: string, current: () => boolean): Promise<void>;
      takeover(taskId: string): Promise<void>;
      release(ticketId: string): Promise<void>;
    },
  ) {}

  register(input: Registration): { admitted(): void; dispose(): void } {
    const previous = this.runs.get(input.offPeakTaskId);
    if (previous && !previous.terminal && !previous.discarded)
      throw new Error("off_peak_execution_already_registered");
    let admit!: () => void;
    const ready = new Promise<void>((resolve) => {
      admit = resolve;
    });
    const run: ResidentExecution = {
      ...input,
      ready,
      admit,
      discarded: false,
      userOwned: false,
      terminal: false,
      completedWritten: false,
      releasedTickets: new Set(),
    };
    this.runs.set(input.offPeakTaskId, run);
    return {
      admitted: admit,
      dispose: () => {
        run.discarded = true;
        admit();
        if (this.runs.get(input.offPeakTaskId) === run) this.runs.delete(input.offPeakTaskId);
      },
    };
  }

  retakeGuard(taskId: string): () => boolean {
    const run = this.runs.get(taskId);
    const renewalId = run?.renewalId;
    return () =>
      run
        ? this.runs.get(taskId) === run &&
          !run.discarded &&
          !run.userOwned &&
          !run.terminal &&
          !run.ticketDelivery &&
          renewalId !== undefined &&
          run.renewalId === renewalId
        : !this.runs.has(taskId);
  }

  isUserOwned(taskId: string): boolean {
    return this.runs.get(taskId)?.userOwned === true;
  }
  has(taskId: string): boolean {
    return this.runs.has(taskId);
  }
  discardTicket(ticketId: string): Promise<void> {
    return this.deps.release(ticketId);
  }

  async handle(event: OffPeakLifecycleNotification): Promise<void> {
    const run = this.runs.get(event.offPeakTaskId);
    if (
      !run ||
      run.discarded ||
      run.executionId !== event.executionId ||
      run.sessionId !== event.sessionId
    )
      return;
    if (event.type === "ticket_needed") {
      if (run.userOwned || run.terminal || event.renewalId <= (run.renewalId ?? 0)) return;
      // The CLI has started the next ticket renewal and the old handover has been consumed by it; late ACKs must not overwrite the new ticket attribution.
      run.ticketDelivery = undefined;
      run.renewalId = event.renewalId;
    }
    if (event.type === "user_takeover") {
      run.userOwned = true;
      run.renewalId = undefined;
    }
    if (event.type === "completed") {
      if (run.terminal) return;
      run.terminal = true;
      run.renewalId = undefined;
    }
    await run.ready;
    if (run.discarded) return;
    switch (event.type) {
      case "ticket_needed": {
        const current = this.retakeGuard(event.offPeakTaskId);
        if (current()) await this.deps.renew(event.offPeakTaskId, current);
        return;
      }
      case "user_takeover":
        await this.deps.takeover(event.offPeakTaskId);
        return;
      case "ticket_released":
        await this.deps.release(event.ticketId);
        run.releasedTickets.add(event.ticketId);
        this.finish(run);
        return;
      case "completed":
        await run.complete(event.outcome);
        run.completedWritten = true;
        this.finish(run);
        return;
      case "state_changed":
        return;
    }
  }

  async deliverTicket(
    taskId: string,
    ticketId: string,
    requestAuth: RequestAuth,
  ): Promise<{ sessionId: string } | undefined> {
    const run = this.runs.get(taskId);
    if (!run || run.discarded) return undefined;
    await run.ready;
    if (run.discarded) return undefined;
    const pendingDelivery = run.ticketDelivery;
    if (pendingDelivery) {
      if (pendingDelivery.control.ticketId !== ticketId) await this.deps.release(ticketId);
      if (run.ticketDelivery === pendingDelivery) await this.sendTicket(run, pendingDelivery);
      return { sessionId: run.sessionId };
    }
    const renewalId = run.renewalId;
    if (renewalId === undefined || run.userOwned || run.terminal) {
      if (ticketId !== run.ticketId) await this.deps.release(ticketId);
      return { sessionId: run.sessionId };
    }
    // The CLI can be completed immediately after the new ticket is installed, and the notification may be earlier than the RPC receipt; register the corresponding ticket first to prevent the old ticket from being released by mistake.
    const delivery: TicketDelivery = {
      previousTicketId: run.ticketId,
      control: {
        sessionId: run.sessionId,
        executionId: run.executionId,
        action: "replace_ticket",
        renewalId,
        ticketId,
        requestAuth: structuredClone(requestAuth),
      },
    };
    run.ticketId = ticketId;
    run.ticketDelivery = delivery;
    await this.sendTicket(run, delivery);
    return { sessionId: run.sessionId };
  }

  /** Reuse the existing synchronization cycle; unknown receipts only retry the same control command, and do not retake tickets or replay tasks. */
  async retryPendingTickets(): Promise<void> {
    await Promise.all(
      [...this.runs.values()].map((run) =>
        run.ticketDelivery ? this.sendTicket(run, run.ticketDelivery) : undefined,
      ),
    );
  }

  private sendTicket(run: ResidentExecution, delivery: TicketDelivery): Promise<void> {
    if (delivery.inFlight) return delivery.inFlight;
    const pending = this.confirmTicket(run, delivery).finally(() => {
      delivery.inFlight = undefined;
    });
    delivery.inFlight = pending;
    return pending;
  }

  private async confirmTicket(run: ResidentExecution, delivery: TicketDelivery): Promise<void> {
    // RPC throwing errors does not mean that the CLI is not installed. The original ticket and credentials are retained, and retakeGuard also prohibits the Host from returning to the queue for retrieval.
    const result = await run.control(delivery.control);
    if (run.discarded || run.ticketDelivery !== delivery) return;
    run.ticketDelivery = undefined;
    if (result.accepted) {
      if (run.renewalId === delivery.control.renewalId) run.renewalId = undefined;
    } else {
      run.ticketId = delivery.previousTicketId;
      await this.deps.release(delivery.control.ticketId);
      this.finish(run);
      if (!run.userOwned && !run.terminal) {
        // Re-application is only allowed if explicitly rejected; synchronous retry must also go through the same renewal entrance to resume scheduling.
        await this.deps.renew(run.offPeakTaskId, this.retakeGuard(run.offPeakTaskId));
        throw new Error("off_peak_ticket_handoff_rejected");
      }
    }
  }

  async cancel(taskId: string): Promise<boolean> {
    const run = this.runs.get(taskId);
    if (!run || run.discarded) return false;
    run.renewalId = undefined;
    // Immediately prevents retrieval numbers in transit from being written back; CLI completed is still the life cycle closing event.
    run.userOwned = true;
    // Registration is earlier than the first round of admission; control requests sent too early will be rejected by the CLI and canceled by losing the user.
    await run.ready;
    if (run.discarded) return true;
    await run.control({ sessionId: run.sessionId, executionId: run.executionId, action: "cancel" });
    return true;
  }

  dispose(): void {
    for (const run of this.runs.values()) {
      run.discarded = true;
      run.admit();
    }
    this.runs.clear();
  }
  private finish(run: ResidentExecution): void {
    if (!run.completedWritten || !run.releasedTickets.has(run.ticketId)) return;
    run.discarded = true;
    if (this.runs.get(run.offPeakTaskId) === run) this.runs.delete(run.offPeakTaskId);
    run.disposed?.();
  }
}
