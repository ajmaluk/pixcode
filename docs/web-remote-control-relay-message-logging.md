# Web Remote Control Relay Message Logging (Disabled)

## Purpose

Record the historical design and current disabling strategy of the remote control relay message flow, avoiding high-frequency message summaries continuing to be written to disk at `~/.pixcode/v2/logs/web-remote-control`.

## Effective Environments

The desktop app currently does not enable relay message trace in either development or production environments, and no longer writes `~/.pixcode/v2/logs/web-remote-control/web-remote-control-relay-YYYY-MM-DD.log`.

Ordinary Web remote control lifecycle logs are not affected and are still written to the main log `~/.pixcode/v2/logs/YYYY-MM-DD.log`.

## Coverage

- Desktop: `packages/desktop/src/main/web-remote-relay/webRemoteControlTransport.ts`

## Log Content

Historical trace was only allowed to output message summaries, not complete payloads. If it is to be re-enabled in the future, this document must first be updated and log volume and sensitive information risks re-evaluated.

Historical summary fields included:

- `type`
- `pair_status` (if present)
- `role` (if present)
- `code` (if present)
- `payload` summary: `pixcode_type` / `requestId` / `bridgeSessionId`
- Desktop `recv` additionally carried `bytes`

## Content Not Recorded

Relay message trace is currently not recorded. Even if re-enabled in the future, outputting the full `data.payload` body must continue to be prohibited, avoiding:

- Log volume expanding linearly with the message flow
- Sensitive information leakage (text content, paths, request parameters)
- Production environment I/O pressure and performance jitter

## Typical Log Prefix

- Desktop disabled: `[web-remote-control][relay-message]`
