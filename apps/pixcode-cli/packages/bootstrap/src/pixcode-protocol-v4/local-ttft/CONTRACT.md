# local-ttft-cli

Only observe CommandInbox, execution and model events, reusing existing fact protocols. Timing does not change call, queue, and retry decisions. Capacity, deduplication and expiration follow the original contract; non-local input does not create new observations.

For complete timing, fields and verification standards, see `docs/monitoring/ttft-stage-telemetry.md`.
