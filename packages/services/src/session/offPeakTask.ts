import type {
  OffPeakCodingPlanSupport,
  OffPeakTaskCreateResult,
  OffPeakTakeNumberAvailability,
  PixCodeOffPeakTask,
  PixCodeOffPeakTaskCreateParams,
  ModelSelection,
} from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

// Idle time task management service channel (not reused with the automation service plane).
// The renderer is directly connected via ProxyChannel (the same paradigm as codingPlanSubscription);
// Polling/number retrieval/cancellation is driven internally by the service and is not exposed to the renderer.

export interface OffPeakUpdateTaskParams {
  title?: string;
  prompt?: string;
  permissionMode?: string;
  /** undefined=Do not change; Off-Peak Submission is not allowed to be cleared to follow the default. */
  modelSelection?: ModelSelection | null;
}

export interface IOffPeakTaskService {
  /** Desensitization of the currently selected provider/connection supports snapshots; secrets do not go through renderer RPC. */
  getCodingPlanSupport(): Promise<OffPeakCodingPlanSupport>;
  /** Instant snapshot of the server-side account quota; only new entries are controlled, POST /ticket is still the final access authority. */
  getTakeNumberAvailability(): Promise<OffPeakTakeNumberAvailability>;
  /** Get the number immediately after creation (it will be dropped into the database after success); if it fails, the stable classification will be returned, and raw errors will not be transmitted across RPC. */
  createTask(params: PixCodeOffPeakTaskCreateParams): Promise<OffPeakTaskCreateResult>;
  cancelTask(offPeakTaskId: string): Promise<PixCodeOffPeakTask | null>;
  pauseTask(offPeakTaskId: string): Promise<PixCodeOffPeakTask | null>;
  continueTask(offPeakTaskId: string): Promise<PixCodeOffPeakTask | null>;
  deleteTask(offPeakTaskId: string): Promise<void>;
  /** Only hide local History lines; do not delete task/session/execution fields. */
  deleteHistory(offPeakTaskId: string): Promise<PixCodeOffPeakTask | null>;
  updateTask(
    offPeakTaskId: string,
    params: OffPeakUpdateTaskParams,
  ): Promise<PixCodeOffPeakTask | null>;
  list(): Promise<PixCodeOffPeakTask[]>;
  get(offPeakTaskId: string): Promise<PixCodeOffPeakTask | null>;
}

export const IOffPeakTaskService = createServiceDescriptor<IOffPeakTaskService>(
  ServiceChannels.OffPeakTask,
);
