# Coding Plan Quota Remaining API

Date: 2026-06-29

## Purpose

The usage dashboard's `Quota remaining` is used to display Coding Plan remaining quota, including 5-hour quota, Weekly quota, and MCP quota.

## API

```http
GET /api/monitor/usage/quota/limit
```

## Authentication

API Key authentication is used.

```http
authorization: <redacted>
```

Notes:

- The `authorization` header directly passes the complete API Key.
- No additional `Bearer` prefix is concatenated.
- The usage dashboard reads the currently selected Coding Plan provider and does not use an ordinary model provider's API Key.

## Quota Card Matching Rules

Quota cards are judged by the `type`, `unit`, and `number` fields in `limits[]` returned by the quota interface.

| Dashboard card | Matching condition                                            |
| -------------- | ------------------------------------------------------------- |
| 5-hour quota   | `type === "TOKENS_LIMIT"` and `unit === 3` and `number === 5` |
| Weekly quota   | `type === "TOKENS_LIMIT"` and `unit === 6`                    |
| MCP quota      | `type === "TIME_LIMIT"` and `unit === 5` and `number === 1`   |

## Percentage Display

The `percentage` returned by the interface is handled as "used percentage".

When the frontend displays the remaining percentage, it uses:

```ts
remainingPercentage = 100 - percentage;
```
