# Bot Workspace State Read and Agent Restart Race

## Problem

When a Bot handles workspace switching or reads workspace configuration, it reads model and mode state through PixCode Protocol's `workspace/readState`. After the call has obtained a workspace client, if that workspace happens to restart because of configuration updates, model switching, or process lifecycle changes, the old client's stdio transport closes before the request is sent, ultimately returning `PixCode agent stdio transport is closed` to the user.

## Semantics

- `workspace/readState` is a read-only request and can reacquire the current workspace client and retry once under a transport-closed race.
- The retry must reacquire the current Environment's client and wait for that Environment's Provider Registry readiness before executing `workspace/readState`; it must not re-push the Registry or credentials from Desktop.
- Only explicit transport-closed errors are retried, without expanding to non-idempotent requests such as creating sessions or sending prompts.
- Retry at most once; if the host has shut down overall or the new Agent is still unavailable, continue throwing the real error from the second request.
