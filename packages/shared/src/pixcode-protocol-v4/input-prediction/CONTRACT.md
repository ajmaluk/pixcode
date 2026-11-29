# remote-input-prediction

Mobile remote control input prediction (ghost hint): mobile sends a read-only `v4/conversation/inputPrediction` query to the desktop based on the draft; the desktop Host forwards it to the CLI for a side-channel model call and returns up to 3 continuation candidates. See `docs/web-remote-control/mobile-input-prediction.md` for the full spec.

This module consists of four parts: `contract.ts` in this directory (wire format schema and pure functions), `packages/services/src/pixcode-agent/inputPredictionSwitch.ts` (Host-side switch), CLI's `input-prediction-handler.ts` (protocol handler), and `input-prediction-sidecar.ts` (model invocation).

Invariants:

- Read-only: prediction does not write to the session, enter history, or emit task events.
- Silent failure: when the switch is off, no model is available, or on timeout/error, always return `unavailable` without reporting an error to mobile.
- `capabilities.inputPrediction` in hello and whether requests are actually forwarded are governed by the same switch; the two must stay consistent.
- A new request in the same session cancels the old one; `requestId` is echoed verbatim so mobile can discard stale responses.
