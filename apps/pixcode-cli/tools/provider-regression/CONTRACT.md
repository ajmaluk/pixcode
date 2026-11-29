# Provider regression

An independent development tool that reads explicit Provider configuration and manifest through the run interface of contract.ts, runs applicable use cases according to the Provider/Model/Case three-level upper limit and continuously saves desensitized snapshots. The only source for detailed behavior is docs/builtin-provider-maintenance/regression-testing.md.

The input configuration is verified by Schema; sessions, attachments and tools are reused and exposed to PixCode App; the reused product processing function and Model Adapter are specifically called. Cleaned up after temporary session is closed, cancellation passed to in-flight requests. Keep the product and try again, do not read daily user configuration, and do not modify product configuration. Side effects are limited to specific provider calls, independent temporary sessions, and report directory writes.

The executor exclusive state, the results are written to the queue to save the immutable snapshot serially. First schedule and every start/end must be persisted; write failure halts the request. outputDir is the report root directory. When omitted, the reports next to the Provider configuration are used, and an independent runId subdirectory is created in each round. The HTML conversion portal only reads the results and does not load credentials or request the network.
