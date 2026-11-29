# Conversation materialization

This module generates transportable views from existing ProductProjections and performs batch hydration on unpublished candidate projections. It does not own sessions, subscriptions, accepted queues, delta logs or clocks, and does not perform IO.

- The publisher retains unique projection references, subscription registries, reservation logs, frame reservations, and backpressure levels.
- Wire snapshot, rows/range and plans read the same projected snapshot; row filtering, tail window and cursor semantics maintain the original contract.
- Admission measurement constructs a temporary candidate QueueItem, which only returns the number of bytes and does not accept input.
- hydration can only modify unpublished candidates explicitly passed in by the caller. Returning the number of bytes indicates that it is commitable; returning null indicates that the candidate must be discarded and rebuilt along the original strict replay path.
- The 16 MiB cap, terminal reserve, batch actions reserve, and true UTF-8 measurements remain unchanged.
- Publisher's public class, import path and export function are compatible; this module does not generate a new running state owner.
