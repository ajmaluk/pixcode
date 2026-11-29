# Todo 80: streamlined JSON Schema outputsupport

> State: Draft, to be discussed
>
> The date of the event is 2026-09-04

## The Problem

Current `responseJsonSchema` is only valid on non-stream `generateText` path:

```text
generateText -> Transmit and encode JSON Schema
streamText   -> Current not transmitted JSON Schema
```

This is not consistent with the JSON Schema, where the request should be addressed in the same way as the contract, but the production party currently uses the non-flow path, so it is not confirmed whether this is the product's immediate capacity expansion or the clear boundary that remains.

## Initial thoughts

- Separately, the JSON Schema needs to be supported and the final object needs to be incremented or returned.
- Priority not new `ModelStreamEvent`: If the product only needs a final result, the complete object can be obtained at the end of the flow, then along the existing result contract.
- If it is true that object augmentation is needed, then separate design of the flow event and the Core/UI consumption link is not anticipated in Todo.
- The first study was conducted with Anthropic Messages, without expanding other API Schemas.

## The book Todo is currently out of print.

- The current production code is not modified;
- The JSON Schema is not a non-stream JSON Schema.
- The event protocol is not designed to be complete.
- It does not handle PDF, tool calls or Provider Config sub-layer.
