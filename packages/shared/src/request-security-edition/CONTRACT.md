# Request security edition

The edition policy provides request security verification capabilities, consumed by callers through existing public entry points.

- Interaction judgment is a side-effect-free policy; it does not read config or hold pending state or another cache.
- Host owns request and cancellation identity, while account credentials are still resolved by the account service; interactive responders cannot override account identity.
- Edition replacements remain contract-compatible with varying specific capabilities; module registration does not alter existing runtime wiring.
