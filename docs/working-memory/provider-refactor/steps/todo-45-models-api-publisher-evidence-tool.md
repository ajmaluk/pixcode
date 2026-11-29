# Todo 45: Models API release proof tool

> state: pending execution; actual directory correction blocked by accesscredential
>
> The date of the event is 2026-08-28
>
> Source: The fact check on the Built-in model after the completion of the Todo 41 / 43

## 0. Task positioning

Provides a pre-release proof tool for the maintainer of Built-in Provider Config. The `Endpoint + API Schema` in the official Provider configuration, combined with the accessmaterials provided when executing, calls the Models API of the manufacturer, generating a current accessmaterials model difference report with the `builtinModelIds`.

```text
PixCode Built-in Provider Config
        |
        | Endpoint + API Schema + builtinModelIds
        v
Publisher Models API Inspector <--- Accessmaterials for the period of execution
        |
        v
Real-time modeldirectory / Recorded Fixture
        |
        v
Structured differences report
        |
        v
Releaseers Artificial Reviews and Modifications Built-in Config
```

It is a release maintainer tool, not a client runtime, registry, config source or fourth layer config overlay. The tooldefault is report only and cannot be automatically changed to `pixcode-builtin.json`.

## 1. Placed with the border

The following are the most commonly used implementations:

```text
packages/provider-node/src/publisher/model-discovery/
```

The official Built-in Release Parser, Provider Schema and Node network capability can be used here, but not from the `@pixcode/provider-node` public root entry pointexport, to avoid relying on the releaseetool when running the application.

The command point is placed:

```text
scripts/provider/inspect-builtin-models.mjs
```

The commandentry point is responsible for only the parameters, accessmaterialsinput and reportutput; protocolrequest, response analysis and differential computation must be testable. Recommended command name expression The generic `validate` of the collection and check proof template, not used to imply complete business validation:

```bash
pnpm provider:inspect-models --provider minimax
```

## 2. The evidence pattern

The tool should support three specific patterns:

1. `live`: Using real accessmaterials to call the Models API, create real-time proof of the identity of the band, endpoint, schema and provider;
2. `fixture`:read de-sensitive, reviewed response Fixture, veriyprotocol analysis and differentiation algorithms;
3. `static`: Only through the formal Parser check Built-in members, the static facts like Rule resolution, do not access the network.

The report must be explicitly marked as a proof of rank. Document examples, Fixture and real-time responses cannot be rewritten as the same verified file.

## 3. Credential and security boundaries

Most Models API manufacturers require API keys, OAuth Tokens or account accessmaterials. Without accessmaterials, it is usually only possible to obtain `401/403`, which cannot prove that the Endpoint current is a real model set.

Accessmaterials are only injected during execution:

- Priority from environment variables or standard inputread;
- Prohibit writing Built-in Config, Fixture, Difference Report or Git;
- Prohibiting passing text through ordinary command-line parameters to avoid access to shell history and process lists;
- report only recordcredential type and irreversible identifier, not recording original value;
- The same manufacturer's OpenAI-compatible and Anthropic-compatible Endpoint requests and records separately, without pushing the other one out of one;
- Start/Individual/Team and other account-specific members continue to use the Account product interface and Account Overlay, while the General Models API does not replace the account rights interface.

When the manufacturer has no Models API, current Endpoint, or no support directoryquery or current accessmaterials, the report must return the specified `unsupported`, `unauthorized` or `unavailable`, and cannot guess directory.

## 4. Current blocking causes

The current block is a full-featured real-time interface that is fully corrected by the Built-in Config, rather than the offline tool code itself:

1. The current working environment does not have accessmaterials available to all Built-in manufacturers;
2. Models API returns are current accessmaterials visible directory arrays, different accounts, regions and plans may differ, anonymous requests cannot be substituted;
3. Models path, authentication methods and response capability fields are not uniform among manufacturers, and must be adapted to the individual protocol and confirmed with real response.
4. OpenAI-compatible responses typically only prove model identity and cannot be corrected accordingly without returning capability such as context, outputlimit and multi-mode;
5. The tool cannot automatically modify the release configuration before real-time proof and manual review are available.

Therefore, current Built-in revision is still a patchwork of the official website and product fact-correcting patches, and cannot claim to have been real-time patched by all Models API manufacturers. Removing real-time correction blockages requires maintenance to provide available testccessmaterials to target vendors, or provide real response to a reliable environment that collects and de-sensitizes them.

## 5. Scope of implementation

- Defining unified discovery results, proof metadata and error classification;
- Implement OpenAI-compatible and Anthropic-compatible Models API adapters;
- From the official Built-in Release read Provider, Endpoint, Schema and `builtinModelIds`;
- generate new, missing, shared members, write differences in size and repeat member reports;
- Support JSON and Markdown output;
- Fixture must be de-sensitive and include source Endpoint, Schema, collection time and evidence state;
- A single Provider failure does not swallow the other Provider's report, but the process is ultimately incomplete with a non-zero-state expression;
- Not directly access the link to the application startup, registry refresh, model selection or ordinary model request;
- Unwritten Config, unknown capability that does not return the interface.

## 6. Test and completion standards

- Fixture covers OpenAI-compatible, Anthropic-compatible, unauthorized, unsupported, deformed responses and split pages;
- Use real Domain Parser read Built-in Release, not copy the Provider/Model Schema;
- Proving that the report does not contain a secret value of the input;
- Proving that the difference in the model directory is only based on the identity of the Provider, the Endpoint and the Schema, and not on the Provider merge;
- At least one proof of authentic de-sensitivity of an OpenAI-compatible and an Anthropic-compatible Endpoint;
- Create and manually review reports for all Built-in Providers with Models API that have provided accessmaterials;
- Providers with no accessmaterials or Models API will ensure that evidence gaps are not disguised as passing;
- The following is a list of the most commonly used methods of measuring the performance of a computer: `pnpm typecheck` `pnpm lint`

## 7. Relationship with the discussion of the access ban on historyrelease

This Todo only deals with the collection of real-time model directory evidence and the reporting of differences. The abandoned Todo 19 discussed the greater Built-in Release business integrity release restrictions, including release liability, static integrity, misrelease/rollback, CI access and client minimum defense lines.

If the release access is reinstated in the future, the report of the Todo 45 can be used as evidence of input, but the Todo 45 itself will not upgrade to a mandatory release access.
