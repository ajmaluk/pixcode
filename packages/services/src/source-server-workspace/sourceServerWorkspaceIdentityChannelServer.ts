import {
  Event,
  type CancellationToken,
  type IChannelServer,
  type IServerChannel,
} from "@pixcode/rpc";
import { ServiceChannels } from "@pixcode/shared";
import {
  conversationTopicFrameSchema,
  encodeTopicWireFrames,
  measureTopicNotificationEnvelopeBytes,
  parseSessionsIndexTopic,
  parseWorkspaceConfigTopic,
  sessionsIndexTopic,
  sessionsIndexTopicFrameSchema,
  TopicWireFrameAssembler,
  V4_WIRE_PROTOCOL_VERSION,
  type TopicWireAssemblyFault,
  type TopicWireFrameCandidate,
  workspaceConfigTopic,
  workspaceConfigTopicFrameSchema,
} from "@pixcode/shared/pixcode-protocol-v4";
import { createServiceLogger } from "../logger/serviceLogger.js";

const log = createServiceLogger("source-server-workspace-identity");

export interface SourceServerWorkspaceIdentityMapping {
  stableIdentity: string;
  canonicalIdentity: string;
}

function isPlainRecord(value: object): value is Record<string, unknown> {
  const prototype = Object.getPrototypeOf(value) as object | null;
  return prototype === Object.prototype || prototype === null;
}

function mapIdentityString(value: string, mappings: ReadonlyMap<string, string>): string {
  const exact = mappings.get(value);
  if (exact) return exact;

  // Bug reason: V4 workspace topic encodes identity into a composite string, and the old whole string lookup table cannot hit it.
  // This causes the stable subscription to be silently discarded at the ACK barrier after receiving the canonical topic. Only registered ones are parsed here
  // The protocol grammar prohibits generic substring replace from accidentally changing user text, paths, or logs.
  const sessionsWorkspaceIdentity = parseSessionsIndexTopic(value);
  if (sessionsWorkspaceIdentity) {
    const mapped = mappings.get(sessionsWorkspaceIdentity);
    if (mapped) return sessionsIndexTopic(mapped);
  }
  const configWorkspaceIdentity = parseWorkspaceConfigTopic(value);
  if (configWorkspaceIdentity) {
    const mapped = mappings.get(configWorkspaceIdentity);
    if (mapped) return workspaceConfigTopic(mapped);
  }
  return value;
}

function mapValue(value: unknown, mappings: ReadonlyMap<string, string>): unknown {
  if (typeof value === "string") return mapIdentityString(value, mappings);
  if (Array.isArray(value)) return value.map((item) => mapValue(item, mappings));
  if (!value || typeof value !== "object") return value;
  // Bug reason: Host old mapper executes Object.entries on any object, and the top-level Uint8Array will degenerate into
  // Numeric key objects, plain Date/ArrayBuffer also lose runtime semantics. Core seam only traverses plain records.
  if (
    ArrayBuffer.isView(value) ||
    value instanceof ArrayBuffer ||
    value instanceof Date ||
    !isPlainRecord(value)
  ) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, mapValue(item, mappings)]),
  );
}

function isTopicWireCandidate(value: unknown): value is TopicWireFrameCandidate {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return (
    (candidate.kind === "complete" || candidate.kind === "fragment") &&
    typeof candidate.topic === "string" &&
    typeof candidate.subscriptionId === "string" &&
    typeof candidate.logicalFrameId === "string" &&
    typeof candidate.logicalFrameOrdinal === "number"
  );
}

/**
 * The Source Server internal CLI wire uses canonical storage identity; the external wire uses stable identity.
 * Once the logical frame has been fragmented, it must first be bounded and reorganized, mapped to the logical value, and then re-fragmented according to the external envelope.
 */
function mapTopicWireEvent(
  event: Event<unknown>,
  mapper: SourceServerWorkspaceIdentityMapper,
  createAssembler: () => TopicWireFrameAssembler<unknown>,
): Event<unknown> {
  return (listener) => {
    const assembler = createAssembler();
    const emitFault = (fault: TopicWireAssemblyFault): void => {
      // Bug reason: The old implementation transparently transmits the original fragment corresponding to the fault directly, and base64 still contains canonical
      // identity; cross-route expire will also discard the completed frames in the same batch. candidate boundary is allowed to be missing
      // In the inner frame, the owned assembler on the control side generates a typed fault and starts the existing resync.
      listener(
        mapper.mapOutgoing({
          wireVersion: V4_WIRE_PROTOCOL_VERSION,
          kind: "complete",
          ...(fault.deliveryKind ? { deliveryKind: fault.deliveryKind } : {}),
          logicalFrameId: fault.logicalFrameId,
          logicalFrameOrdinal: fault.logicalFrameOrdinal,
          topic: fault.topic,
          subscriptionId: fault.subscriptionId,
        }),
      );
    };
    return event((value) => {
      if (!isTopicWireCandidate(value)) {
        listener(mapper.mapOutgoing(value));
        return;
      }
      const assembled = assembler.accept(value);
      for (const item of assembled) {
        if (item.kind === "fault") {
          emitFault(item.fault);
          continue;
        }
        if (item.kind !== "complete") continue;
        const frame = mapper.mapOutgoing(item.frame) as {
          topic: string;
          subscriptionId: string;
        };
        try {
          const wires = encodeTopicWireFrames(frame, {
            deliveryKind: item.deliveryKind,
            topic: frame.topic,
            subscriptionId: frame.subscriptionId,
            logicalFrameId: value.logicalFrameId,
            logicalFrameOrdinal: value.logicalFrameOrdinal,
            measurePhysicalFrameBytes: (wire) =>
              measureTopicNotificationEnvelopeBytes(wire).maxBytes,
          });
          for (const wire of wires) listener(wire);
        } catch (error) {
          // Bug reason: encode exception will be treated as stdio transport after bubbling up from Emitter listener
          // protocol_parse_error, tearing down the entire CLI runtime with it. Mapping seam only lets the current topic resync.
          log.warn("failed to encode mapped topic frame", {
            topicLength: frame.topic.length,
            subscriptionId: frame.subscriptionId,
            error: error instanceof Error ? error.message : String(error),
          });
          emitFault({
            deliveryKind: item.deliveryKind,
            reasonCode: "proto.frameMappingEncodingFailed",
            logicalFrameId: value.logicalFrameId,
            logicalFrameOrdinal: value.logicalFrameOrdinal,
            topic: frame.topic,
            subscriptionId: frame.subscriptionId,
          });
        }
      }
    });
  };
}

export class SourceServerWorkspaceIdentityMapper {
  private readonly stableToCanonical = new Map<string, string>();
  private readonly canonicalToStable = new Map<string, string>();

  public register(mapping: SourceServerWorkspaceIdentityMapping): void {
    this.stableToCanonical.set(mapping.stableIdentity, mapping.canonicalIdentity);
    this.canonicalToStable.set(mapping.canonicalIdentity, mapping.stableIdentity);
  }

  public mapIncoming<T>(value: T): T {
    return mapValue(value, this.stableToCanonical) as T;
  }

  public mapOutgoing<T>(value: T): T {
    return mapValue(value, this.canonicalToStable) as T;
  }
}

class SourceServerWorkspaceIdentityServerChannel<TContext> implements IServerChannel<TContext> {
  public constructor(
    private readonly inner: IServerChannel<TContext>,
    private readonly mapper: SourceServerWorkspaceIdentityMapper,
  ) {}

  public async call<T>(
    context: TContext,
    command: string,
    args?: unknown,
    cancellationToken?: CancellationToken,
  ): Promise<T> {
    const result = await this.inner.call<T>(
      context,
      command,
      this.mapper.mapIncoming(args),
      cancellationToken,
    );
    return this.mapper.mapOutgoing(result);
  }

  public listen<T>(context: TContext, event: string, arg?: unknown): Event<T> {
    const innerEvent = this.inner.listen<unknown>(context, event, this.mapper.mapIncoming(arg));
    if (event === "onDynamicConversationFrame") {
      return mapTopicWireEvent(
        innerEvent,
        this.mapper,
        () => new TopicWireFrameAssembler(conversationTopicFrameSchema),
      ) as Event<T>;
    }
    if (event === "onDynamicSessionsIndexFrame") {
      return mapTopicWireEvent(
        innerEvent,
        this.mapper,
        () => new TopicWireFrameAssembler(sessionsIndexTopicFrameSchema),
      ) as Event<T>;
    }
    if (event === "onDynamicWorkspaceConfigFrame") {
      return mapTopicWireEvent(
        innerEvent,
        this.mapper,
        () => new TopicWireFrameAssembler(workspaceConfigTopicFrameSchema),
      ) as Event<T>;
    }
    return Event.map(innerEvent, (value) => this.mapper.mapOutgoing(value)) as Event<T>;
  }
}

/**
 * Remote Core unique workspace identity mapping seam.
 *
 * source-server-workspace channel returns the real canonical key for migration diagnosis; other business channels
 * Only the control end stable identity is observed, and the remote implementation only observes the canonical storage key.
 */
export class SourceServerWorkspaceIdentityChannelServer<
  TContext = string,
> implements IChannelServer<TContext> {
  public constructor(
    private readonly inner: IChannelServer<TContext>,
    private readonly mapper: SourceServerWorkspaceIdentityMapper,
  ) {}

  public registerChannel(channelName: string, channel: IServerChannel<TContext>): void {
    this.inner.registerChannel(
      channelName,
      channelName === ServiceChannels.SourceServerWorkspace
        ? channel
        : new SourceServerWorkspaceIdentityServerChannel(channel, this.mapper),
    );
  }

  public ready(): void {
    this.inner.ready?.();
  }
}
