import type { CommandPayloadMap } from "@pixcode/shared/pixcode-protocol-v4";
import type { SendInputOptions } from "../app/types.js";

/** The original session record has a count; the lease does not create a second running state or scheduling lock. */
export interface SessionResidencyFinalizationOwner {
  residencyFinalizationCount?: number;
}
export type ModelExecutionInput = NonNullable<CommandPayloadMap["sendText"]["modelExecution"]>;
export type ModelExecutionContext = NonNullable<SendInputOptions["modelExecution"]>;

export interface SessionExecutionContract {
  /** After canceling the execution, wait for all original instances to finish and exit in progress, and do not estimate the completion based on time. */
  waitForSessionResidencyFinalization(owner: SessionResidencyFinalizationOwner): Promise<void>;
  /** Copy and freeze this round of request authentication, and do not persist the credentials. */
  createModelExecutionContext(input: ModelExecutionInput): ModelExecutionContext;
  /** Synchronously increase the original record count and return the idempotent release function. */
  acquireSessionResidencyFinalization(owner: SessionResidencyFinalizationOwner): () => void;
  /** Hold it first and then execute it. It will be released on success, failure or synchronous error, and errors will not be swallowed. */
  runWithSessionResidencyFinalization<T>(
    owner: SessionResidencyFinalizationOwner,
    run: () => Promise<T>,
  ): Promise<T>;
}
