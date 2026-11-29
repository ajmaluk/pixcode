import {
  TopicWireFrameAssembler,
  type TopicWireAssemblyEvent,
  type TopicWireAssemblyFault,
  type TopicFrameDeliveryKind,
  type TopicWireFrameCandidate,
} from "@pixcode/shared/pixcode-protocol-v4";
import { logger } from "@/logger.js";

export interface TopicWireDecoder {
  accept(wire: TopicWireFrameCandidate): void;
  /** same-sub recovery: Only clear the fail-closed flag and retain the assembler ordinal tombstone. */
  recover(topic: string, subscriptionId: string): void;
  discard(topic: string, subscriptionId: string): void;
  clear(): void;
}

/**
 * renderer side physical → logical atomic boundary. The assembler only works when the pieces are assembled and the verification passes.
 * Output logical frame; 30s timeout is driven by a single recently expired timer to avoid creating a timer for each slice.
 */
export function createTopicWireDecoder<F extends { topic: string; subscriptionId: string }>(
  assembler: TopicWireFrameAssembler<F>,
  deliver: (frame: F, deliveryKind: TopicFrameDeliveryKind) => void,
  onFault?: (fault: TopicWireAssemblyFault) => void,
): TopicWireDecoder {
  let expiryTimer: ReturnType<typeof setTimeout> | null = null;
  const faultedRoutes = new Set<string>();
  const routeKey = (topic: string, subscriptionId: string) => `${topic}\0${subscriptionId}`;

  const handleEvents = (events: TopicWireAssemblyEvent<F>[]): void => {
    const faults = events.filter((event) => event.kind === "fault");
    const failedInBatch = new Set<string>();
    const healingRoutes = new Set<string>();
    for (const event of events) {
      if (event.kind === "complete" && event.deliveryKind === "recovery") {
        healingRoutes.add(routeKey(event.frame.topic, event.frame.subscriptionId));
      }
    }
    for (const { fault } of faults) {
      const key = routeKey(fault.topic, fault.subscriptionId);
      // assembler.accept will first expire the old assembly and then process the current wire. If the current wire is
      // Higher ordinal recovery that has been fully verified, the same batch of old online timeout has been authoritatively overwritten by it,
      // Do not report the fault first and then discard the recovery.
      if (healingRoutes.has(key)) continue;
      failedInBatch.add(key);
      faultedRoutes.add(key);
      assembler.abort(fault.topic, fault.subscriptionId);
      // Bug root cause: This is originally logger.warn, but the logger.warn of renderer under production build is complete
      // no-op (see isRendererProductionBuild in logger.ts). Assembly rejection is for fail-closed links
      // **The first ring** - the final state of contentRejected later is derived from it - but in the packaged version, not a single line of it is placed on the disk. Users
      // There is no way to check when `fault.subscription.contentRejected` is reported (this is the case on 2026-11-03: dev build
      // The certificate has not been triggered, and the packaged version cannot be confirmed or ruled out). Change to the lifecycle channel and let the packaged version retain this diagnosis.
      logger.lifecycle.warn("v4 topic wire physical assembly rejected", {
        deliveryKind: fault.deliveryKind,
        event: "v4.topic_wire.physical_assembly.rejected",
        logicalFrameId: fault.logicalFrameId,
        logicalFrameOrdinal: fault.logicalFrameOrdinal,
        module: "ui.v4.topic_wire_decoder",
        reasonCode: fault.reasonCode,
        subscriptionId: fault.subscriptionId,
        topic: fault.topic,
      });
      onFault?.(fault);
    }
    for (const event of events) {
      if (event.kind !== "complete") continue;
      const key = routeKey(event.frame.topic, event.frame.subscriptionId);
      if (event.deliveryKind === "recovery") faultedRoutes.delete(key);
      // The same accept may be [superseded fault(A), complete(A)], and the same route must be
      // fail closed; but accept(B) will also expire other route A, so healthy B cannot be lost by mistake.
      if (failedInBatch.has(key) || faultedRoutes.has(key)) continue;
      deliver(event.frame, event.deliveryKind);
    }
  };

  const scheduleExpiry = (): void => {
    if (expiryTimer) {
      clearTimeout(expiryTimer);
      expiryTimer = null;
    }
    const nextExpiryAt = assembler.nextExpiryAt;
    if (nextExpiryAt === null) return;
    expiryTimer = setTimeout(
      () => {
        expiryTimer = null;
        handleEvents(assembler.expire(Date.now()));
        scheduleExpiry();
      },
      Math.max(0, nextExpiryAt - Date.now()),
    );
  };

  return {
    accept(wire) {
      const key = routeKey(wire.topic, wire.subscriptionId);
      if (faultedRoutes.has(key)) {
        // When resync is late, old online fragments may still fault and close the route;
        // The real recovery will then be permanently swallowed by the old gate. deliveryKind is publisher
        // Authoritative envelope facts, so only exact recovery can solve gates atomically, never guesswork by RPC timing.
        if (wire.deliveryKind !== "recovery") return;
        faultedRoutes.delete(key);
        assembler.abort(wire.topic, wire.subscriptionId);
      }
      handleEvents(assembler.accept(wire));
      scheduleExpiry();
    },
    recover(topic, subscriptionId) {
      // faultedRoutes cannot be cleaned up by unsubscribe/discard alone: ​​otherwise same-sub
      // The higher ordinal of recovery will be permanently swallowed. Here we only solve the fail-closed door, assembler
      // The settled ordinal is retained, and the late and old fragment will still be silently discarded.
      faultedRoutes.delete(routeKey(topic, subscriptionId));
      assembler.abort(topic, subscriptionId);
      scheduleExpiry();
    },
    discard(topic, subscriptionId) {
      faultedRoutes.delete(routeKey(topic, subscriptionId));
      assembler.discard(topic, subscriptionId);
      scheduleExpiry();
    },
    clear() {
      faultedRoutes.clear();
      assembler.clear();
      if (expiryTimer) {
        clearTimeout(expiryTimer);
        expiryTimer = null;
      }
    },
  };
}
