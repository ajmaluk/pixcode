# Anthropic Authorization Header

## Background

PixCode Anthropic Messages requests default dependence on AI SDK It's... `apiKey` Configure Send `x-api-key`. Part Anthropic-compatible Gateway is pressed simultaneously `Authorization` (a) Read the same document; If only sent `x-api-key` There are inconsistencies between requests for primary dialogue, connectivity detection and the Repo Wiki short request.

## Objective

- Normal Anthropic transport request must be carried simultaneously `x-api-key: <api-key>` and `Authorization: Bearer <api-key>`.
- User or Run-time Visibility Configuration `Authorization` Still prioritize, avoid covering Star Plan, securely verify that Header or proxy has a synonym.
- Start Plan Anthropic endpoint Reservations `Authorization: Bearer <pixcode-jwt>`, and complete `x-api-key: <pixcode-jwt>`, keep the same as the normal Anthropic double header.
- `anthropic-version: 2023-06-01` and existing `anthropic-beta`/runtime headers act the same.

## Impact

- Agent Main model request: `@pixcode/adapters` Anthropic programr registry.
- Set up page connectivity detection: `packages/services` Anthropic endpoint check.
- Repo Wiki Model Short Request: Handwritten Anthropic Messages HTTP Request.

## Non-target

- OpenAI, OpenAI-compatible I'm not sure what I'm talking about, but I'm not sure what I'm saying.
- No, no, no, no. Plan The Beyer semantic is changed to nudity token.
- No new protocol fields; This is the assembly act of provider runtime header.
