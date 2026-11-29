# Model Capability Resolution (Historic design, retired)

> This article originally described the old implementation of `models.dev`, Model Catalog, configuration override and the default strategy of inferring model capabilities by modelId.
> This implementation has been retired by Provider Refactor and cannot be used as a basis for current code or new features.

The only fact chain currently is:

```text
PixCode Built-in Model Config Rules
              +
Personal Model Config Rules
              |
              v
Effective Model Config
              |
              v
Provider Registry lookup / validate
              |
              v
ModelFactory
              |
              v
Active Model.properties / optionSpecs / options
```

The current implementation must not:

- Complete runtime capabilities from `models.dev`, Model Catalog or remote model metadata;
- Infer context, reasoning, input and output formats or request parameters in production code based on specific modelId;
- Let Runtime Config, Turn, Adapter Registry or UI capability map save the second copy of the model facts;
- Bring old `modelCatalog.overrides` into the current Config, Registry or Runtime.

Published Legacy CLI Provider/Model JSON is only read at the private parsing boundary of the one-time importer and immediately converted to the Personal Provider
Config and Personal Model Config Rules.

For current specifications see:

- [`configuration.md`](../../../../../docs/working-memory/provider-refactor/design/registry/configuration.md)
- [`registry.md`](../../../../../docs/working-memory/provider-refactor/design/registry/registry.md)
- [`model-creation.md`](../../../../../docs/working-memory/provider-refactor/design/registry/model-creation.md)
- [`contract.md`](../../../../../docs/working-memory/provider-refactor/design/model/contract.md)
