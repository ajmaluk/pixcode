# 06 — Device displays "connection failure" when life cycle operation fails but the connection is still in place

Status: needs-triage

## Parent

[01 — Stop and restart remote service on the device card](01-stop-restart-remote-service.md)

## Problem

Online connections are still available when updating or restarting failed before the exit of an older process at the remote end (e.g., no response from a remote service). Host follows the failed update and restores the status to `online` And take the mistake. The 5-D model project " Nonoffline / error " to " connect failed ". `packages/ui/src/lib/remoteConnectionPresentation.ts` . The device card displays the connection failed, but the connection is actually available and will not be restored automatically.

- Update failed: Stock behaviour, this function existed before.
- Restart failed: #04 follows the same portal and shows the same performance.

## To be determined

- When the operation fails but the connection is still in place, what should be shown by the device; Whether the error is displayed only through the toast, operation log and failed details, or whether it is kept on the connection status.
- Whether to process updates and restarts in a uniform manner.

## Comments

2026-10-21: In the implementation evaluation, this is confirmed and a separate promissory note is issued.
