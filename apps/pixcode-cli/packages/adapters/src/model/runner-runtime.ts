import type { RequestVerificationReason } from "@pixcode/shared";
import { generateText as aiGenerateText, streamText as aiStreamText } from "ai";
import type {
  ModelProperties,
  ModelRequestAuth,
  ModelRequestSessionFeature,
  ModelTextRequest,
  TraceContext,
} from "@pixcode/contracts";
import type { PixCodeProviderAccountAccess } from "@pixcode/shared";
import type { AiSdkResolvedModel } from "./model-execution.js";

export type AiSdkGenerateTextOptions = Parameters<typeof aiGenerateText>[0];
export type AiSdkGenerateTextResult = Awaited<ReturnType<typeof aiGenerateText>>;
export type AiSdkStreamTextOptions = Parameters<typeof aiStreamText>[0];
export type AiSdkStreamTextResult = ReturnType<typeof aiStreamText>;
export type ResolvedAiSdkModel = AiSdkResolvedModel & {
  properties: ModelProperties;
  accountAccess?: PixCodeProviderAccountAccess;
};

export interface AiSdkModelRuntime {
  generateText(options: AiSdkGenerateTextOptions): Promise<AiSdkGenerateTextResult>;
  streamText(options: AiSdkStreamTextOptions): AiSdkStreamTextResult;
}

export interface AiSdkModelTextRequest extends ModelTextRequest {
  abortSignal?: AbortSignal;
  traceContext?: TraceContext;
  // Start Plan's account authentication materials are refreshed according to attempt; the adapter's internal retry is also a real model request.
  // must be in every attempt Give before sending core/host A chance to refresh.
  refreshRuntimeHeadersBeforeAttempt?: (input: {
    accountAccess?: PixCodeProviderAccountAccess;
    expectedAccountScope?: string;
    rejectedProjectTokenFingerprint?: string;
    attempt: number;
    reason?: RequestVerificationReason;
    abortSignal?: AbortSignal;
    providerId: string;
    modelId: string;
    traceContext?: TraceContext;
  }) => Promise<{
    headersApplied: boolean;
    requestAuth?: ModelRequestAuth;
  }>;
  // The adapter test and development state often use the source file directly; here, the SSE idle timeout incrementing sequence number transparently transmitted by core recovery is explicitly received.
  streamIdleTimeoutRetryNumber?: number;
  // The same source file loading boundary also needs to explicitly catch the compact dedicated provider stream boundary.
  // Prevent adapter independent typecheck from losing this runtime-only field when the contracts build artifact has not yet been refreshed.
  preserveProviderStreamBoundaries?: boolean;
  // The session capability tag of the runtime layer only reaches the adapter (docs/design/v2/model/session-features-header.md) through the calling context.
  // It does not belong to the business ModelTextRequest; it is caught here when the runner expands the calling context.
  modelRequestSessionFeatures?: readonly ModelRequestSessionFeature[];
}

export const defaultRuntime: AiSdkModelRuntime = {
  generateText: aiGenerateText,
  streamText: aiStreamText,
};
