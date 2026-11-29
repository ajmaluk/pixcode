# local-ttft-contract

Public contract for the protocol and local async log queue. No file or network I/O; writes are injected by the adapter. Correlation, capacity, and clock skew are all bounded, and `localOnly` is frozen at send start.

See `docs/monitoring/ttft-stage-telemetry.md` for full timing, fields, and verification criteria.
