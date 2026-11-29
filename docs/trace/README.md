# CLI Agent Trace

This directory definition `apps/pixcode-cli` Internal Agent The OpenTelemetry enforcement link. The document is divided into core norms and thematic references, with two tiers: the design, boundaries and access modalities of the core norm to define stability; The topics refer to the bottom-up concepts, the full field, and running time and operational details.

## Document Structure

| Level              | Documentation                                                                             | Contents                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Core norms         | [CLI Agent Telemetry Design and Development Code](./cli-agent-telemetry.md)               | Data models, chain tripping, design principles, access, privacy constraints and queries  |
| Topical references | [OpenTelemetry concept and PixCode Take it or leave it](./reference/otel-concepts.md)     | Resources, Context, SpanContext, Parent, Link, Event, etc.                               |
| Topical references | [Span, Attribute, Event and Metric Dictionary](./reference/schema-reference.md)           | Full field, enumeration, missing semantics, compatible projection, events and indicators |
| Topical references | [Runtme, Privacy, Performance and ARMS References](./reference/runtime-and-operations.md) | Runtime Life Cycle, Transmission, Sensitization, Capacity, Testing, Query and Dashboard  |

Core norms and thematic references collectively describe current realization: design principles and operational access are based on core norms; Field definitions, operational behaviour and platform statistical calibres are based on the corresponding thematic references; The method signature and type constraint is based on TypeScript Contractors.

## Neighboring but independent local observations

- [Desktop Readerer User Operation Trace](./desktop-renderer-user-action-trace.md)
- [CLI Local Usage Observability](../../apps/pixcode-cli/docs/design/v2/usage-observability.md)
- [CLI Local Debug Observability](../../apps/pixcode-cli/docs/design/v2/debug-observability.md)

Only Desktop UI semantic operation recorded by Desktop Reader Trace, not disseminated to CLI; Save Usage and Debug documents in CLI In the package, describe the local SQLite fact sources and local debugging facilities. They don't belong. CLI Agent ARMS Trace Schema, which can be used for track reconciliation and failure diagnosis.

## Historical design

The following documents are used only for retroactive purposes and cannot be used as a basis for adding new Span, Attribute, Event, Metric, Query or Big Disk:

- [V1 Model API Observable design](./archive/model-api-observability-v1.md)
- [V2 Turn Trace Visible Design](./archive/turn-trace-observability-v2.md)
- [V4 V5 Upgrade Design](./archive/telemetry-v4-to-v5-upgrade-design.md)

## Document Maintenance Rules

1. The core norms are updated when overall principles, access interfaces or system boundaries change.
2. The corresponding thematic references must be updated when new or modified Span, Attribute, Event, Metric, enumerator, aliases, privacy or statistical calibres are added; The complete field dictionary must be synchronized with code changes.
3. Post-phase review and migration programme completed `archive/`, do not keep multiple versions in the home directory.
4. Codes, tests, ARMS Query and Dashboard cannot rely on an archive document.
