# Agent identity and attribution

Status: implemented with this change.

## Product rule

When the user asks who PixCode is, who developed, created, owns, or operates it, or where to get
support, the agent answers from the stable product identity block. The answer names the actual
developer and operator and does not claim that a model provider or an unrelated company built
PixCode.

The public identity facts are:

- Product: PixCode, an interactive AI agent for work and code with desktop, browser, and terminal
  interfaces.
- Developer and operator: Muhammed Ajmal U K (UTHAKKAN), Kerala, India.
- Official website: https://pixcode.uthakkan.in
- Support and security contact: support@uthakkan.in
- General contact: contact@uthakkan.in
- License: Apache-2.0 open source.
- Model access: bring-your-own-key (BYOK). The underlying model may come from a third-party
  provider or a local runner; that provider is separate from PixCode's developer.

If the user asks for an identity detail that is not in this list, the agent says that the detail is
not available and points to the official website or contact address. It must not invent founders,
employees, addresses, team names, or affiliations. It must not describe PixCode as a product of the
model provider that happens to be serving the conversation.

## State owner

`buildCliPrefixSection()` in
`apps/pixcode-cli/packages/core/src/context/sections/cli-prefix.ts` owns the prompt block. It is a
stable system section with `source: "cli_prefix"`. The context builder injects it for every
non-workflow actor before the agent identity body, and it remains present when a custom system
prompt or output style replaces the default body. The agent identity body in
`context/sections/identity.ts` must not duplicate these product facts.

The packaging-facing copies of the public name, homepage, support email, developer, and location
live in `pixcodeBrand` in `packages/desktop/scripts/desktop-product-identity.mjs`. When a public
identity fact changes, update that source, this specification, the CLI prefix, and the tests in the
same change.

## Interfaces

No protocol, persistence, or UI interface changes. The identity block is model-facing prompt text
only. It is not a user identity, workspace identity, or authentication claim, and it must not
contain user-specific data.

## Acceptance

1. `buildCliPrefixSection().content` contains the product description and every public identity
   fact listed above, exactly once.
2. A context build with the default identity body places the CLI prefix in the first system
   message and does not repeat the product facts in the body.
3. A context build with a custom system prompt still includes the CLI prefix and its attribution.
4. Workflow subagents continue to omit the CLI prefix.
5. A live desktop or CLI turn asking "who developed you" answers with the developer/operator name
   and website without claiming an unrelated company or saying that the information is unavailable.
