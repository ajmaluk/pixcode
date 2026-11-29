# Release Platform Contract

It's... z-code v1 contract entrance with stand-alone packing platform.

| Documentation                                                                                                   | Purpose                                                                              |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [`release-candidate.v1.schema.json`](./release-candidate.v1.schema.json)                                        | Machine validation of candidate versions and platform products                       |
| [`release-platform.v1.openapi.yaml`](./release-platform.v1.openapi.yaml)                                        | Control plane REST API OpenAPI 3.1 Description                                       |
| [`release-platform-api-v1.md`](./release-platform-api-v1.md)                                                    | Status machines, verification rules, errors, events, safety and movement constraints |
| [`docs/adr/0004-release-packaging-platform-contract.md`](../../adr/0004-release-packaging-platform-contract.md) | Why is the Platform hosting candidate status and official release                    |

## v1 must be completed before it is achieved

1. Will `release-candidate.v1.schema.json` Incorporates the Platform service and worker conformity testes.
2. Unifiedly, notes review as `sha256:<hex>` + RFC 8785 JCS Calculating.
3. Match the current runner share directory as object storage candidate prefix; Shared directories cannot enter the platform API.
4. Platform server must reread objects and verify size, SHA-256, SHA-512 and basic updates YAML.
5. Release interfaces must achieve level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level, level of `publish_failed_retryable` Try again.

Current z-code Medium `release:approve` The shared directory with the runner is a migration compatible path and is not a final state source for platform v1; No additional generation in the warehouse `candidate-manifest.json`.
