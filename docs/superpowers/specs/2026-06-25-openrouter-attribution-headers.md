# OpenRouter Attribution Headers

## Background

PixCode Model requests and service side business requests have been carried `X-Title` Like the source of the header. OpenRouter app access requires the application of both OpenRouter-specific Title and Category fields so that requests can be correctly attributed when passing OpenRouter or compatible gateways.

## Objective

- Retain existing `X-Title`, does not change existing upstream compatibility behaviour.
- The default source for OpenRouter projecter is header carrying:
  - `X-OpenRouter-Title: PixCode`
  - `X-OpenRouter-Categories: programming-app`
- Adjudication of uniform reuse `@pixcode/shared` It's... `isOpenRouterBaseUrl()`: parsing processor runtime `baseURL`, the protocol is required `https:` And host as `openrouter.ai` Or its sub-area.
- Override model connectivity check, Repo Wiki/Git (c) Submission of message model requests, and pixcode-cli/bootstrap Generates provider heads.

## Non-target

- No protocol fields added, no changes `@pixcode/protocol`.
- Do not change user visible overlay `X-Title` (a) Semantics; OpenRouter projecter default field is kept when the user overwrites the old field.
- Do not give OpenRouter program or normal PixCode Backend operations API Request to add OpenRouter special header.
- No modification of the generator or historical package bookle, and the source code change will enter the product at subsequent build.

## Authentication

- Updates the single expectations of source header and bootstrap projecter.
- Execute relevant orientation.
- Execute as required by warehouse `pnpm typecheck` and `pnpm lint`.
