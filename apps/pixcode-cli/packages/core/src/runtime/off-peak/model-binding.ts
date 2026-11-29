import { AsyncLocalStorage } from "node:async_hooks";
import { isOffPeakTicketExpiredCode } from "@pixcode/shared";
import {
  modelDescriptorOf,
  type Model,
  type ModelRequestAuth,
  type ModelRequestAuthSource,
  type ModelRequestDependencies,
} from "@pixcode/contracts";
import { projectExecutionErrorPayload } from "../helpers/turn-errors.js";
import type { OffPeakLifecycle } from "./lifecycle.js";

export interface OffPeakModelBinding {
  readonly requestDependencies: ModelRequestDependencies;
  wrap(model: Model): Model;
  release(): void;
}

const bindings = new WeakMap<ModelRequestDependencies, OffPeakModelBinding>();
export function getOffPeakModelBinding(
  dependencies?: ModelRequestDependencies,
): OffPeakModelBinding | undefined {
  return dependencies ? bindings.get(dependencies) : undefined;
}

/** Dynamic credentials only reside in memory; the ticket records for one request are isolated to avoid concurrent requests from misclassifying old tickets to new tickets. */
export class OffPeakTicketAuthority {
  private ticketId: string;
  private requestAuth: ModelRequestAuth | undefined;
  private readonly attempts = new AsyncLocalStorage<{ ticketId: string }>();

  constructor(
    private readonly lifecycle: OffPeakLifecycle,
    private readonly initial: {
      ticketId: string;
      requestAuth?: ModelRequestAuth;
      requestAuthSource?: ModelRequestAuthSource;
      providerId: string;
      providerErrorCode: string;
    },
  ) {
    this.ticketId = initial.ticketId;
    this.requestAuth = initial.requestAuth && structuredClone(initial.requestAuth);
  }

  replaceTicket(renewalId: number, ticketId: string, auth: ModelRequestAuth): boolean {
    if (!this.lifecycle.replaceTicket(renewalId, ticketId)) return false;
    // replaceTicket only resolves Promise synchronously; waits for the party to install new credentials before restoring, and does not expose the semi-updated state.
    this.ticketId = ticketId;
    this.requestAuth = structuredClone(auth);
    return true;
  }

  createBinding(): OffPeakModelBinding {
    const lease = this.lifecycle.retainIdleModelRound();
    let released = false;
    const requestDependencies: ModelRequestDependencies = {
      requestAuth: {
        source: {
          resolve: async (input) => {
            if (released) throw new Error("off_peak_round_completed");
            const ticketId = await this.lifecycle.waitForTicket(input.abortSignal);
            if (ticketId !== this.ticketId) throw new Error("off_peak_ticket_mismatch");
            const attempt = this.attempts.getStore();
            if (attempt) attempt.ticketId = ticketId;
            const auth = this.requestAuth ?? (await this.initial.requestAuthSource?.resolve(input));
            if (!auth) throw new Error("off_peak_request_auth_missing");
            // Analyze possible ticket exchange during initial authentication; return materials with the same ticket as this record.
            if (ticketId !== this.ticketId)
              return requestDependencies.requestAuth!.source!.resolve(input);
            return structuredClone(auth);
          },
        },
      },
    };
    const retryExpired = (error: unknown, ticketId: string, signal?: AbortSignal): boolean => {
      if (signal?.aborted) return false;
      const attribution = projectExecutionErrorPayload(error).attribution;
      if (
        attribution?.providerId !== this.initial.providerId ||
        (attribution.providerErrorCode !== this.initial.providerErrorCode &&
          !isOffPeakTicketExpiredCode(attribution.providerErrorCode))
      )
        return false;
      // If the old request is later than the ticket exchange and fails, it will be retried directly with the current ticket, without re-applying or releasing new tickets.
      if (ticketId !== this.ticketId && !this.lifecycle.ownedByUser && !this.lifecycle.terminal)
        return true;
      return this.lifecycle.ticketExpired(ticketId) !== undefined;
    };
    const { lifecycle, attempts } = this;
    const wrap = (model: Model): Model =>
      Object.freeze<Model>({
        ...modelDescriptorOf(model),
        bind: (options) => wrap(model.bind(options)),
        async generateText(request) {
          while (true) {
            if (released) throw new Error("off_peak_round_completed");
            const attempt = {
              ticketId: await lifecycle.waitForTicket(request.abortSignal),
            };
            try {
              return await attempts.run(attempt, () => model.generateText(request));
            } catch (error) {
              if (!retryExpired(error, attempt.ticketId, request.abortSignal)) throw error;
            }
          }
        },
        async *streamText(request) {
          while (true) {
            if (released) throw new Error("off_peak_round_completed");
            const attempt = {
              ticketId: await lifecycle.waitForTicket(request.abortSignal),
            };
            const controller = new AbortController();
            const abortSignal = request.abortSignal
              ? AbortSignal.any([request.abortSignal, controller.signal])
              : controller.signal;
            const iterator = model.streamText({ ...request, abortSignal })[Symbol.asyncIterator]();
            let delivered = false;
            try {
              while (true) {
                const next = await attempts.run(attempt, () => iterator.next());
                if (next.done) return;
                delivered = true;
                yield next.value;
              }
            } catch (error) {
              // Delivered content is handled by the existing flow recovery path; here only rejected requests that produce no output are retried.
              if (delivered || !retryExpired(error, attempt.ticketId, request.abortSignal))
                throw error;
            } finally {
              // Closing the iterator may refuse or never end, having overwritten the original error and stuck switching tickets.
              // First cancel the underlying request and then clean it independently; cleaning cannot control the request result and life cycle closure.
              controller.abort();
              void Promise.resolve()
                .then(() => attempts.run(attempt, () => iterator.return?.()))
                .catch(() => {});
            }
          }
        },
      });
    const binding: OffPeakModelBinding = {
      requestDependencies,
      wrap,
      release() {
        if (released) return;
        released = true;
        lease.release();
      },
    };
    bindings.set(requestDependencies, binding);
    return binding;
  }
}
