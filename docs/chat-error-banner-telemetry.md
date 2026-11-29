# Chat Error Banner Telemetry (V4 Pending Migration)

`chatErrorBannerTelemetry.ts` currently only has helpers/tests and no V4 production call sites; error banner exposure, CTA clicks, and dismiss cannot be considered reported.

When reconnecting, deduplication should be based on V4 error fingerprint and pane lifecycle, repeated reporting with render counts is prohibited, and verification is required under both desktop/mobile delivery profiles. Before production wiring is complete, monitoring dashboards must mark this data as missing.
