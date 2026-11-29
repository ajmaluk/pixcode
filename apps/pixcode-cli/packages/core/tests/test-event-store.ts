import { InMemorySessionEventStore, type SessionEventStorePort } from "@pixcode/contracts";

/**
 * The event store used for core testing directly reuses the production implementation of contracts to avoid handwritten avatars and production behavior drift.
 * Select `unbounded` here: core testing focuses on runtime semantics, does not verify the retention policy, and retains all events for assertion.
 */
export function createTestSessionEventStore(): SessionEventStorePort {
  return new InMemorySessionEventStore({ retention: "unbounded" });
}
