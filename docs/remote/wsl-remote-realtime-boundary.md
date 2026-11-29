# WSL Remote workspace restoration border restoration

> ** State: Historical failure record, boundary conclusion still valid.** In the text `sendPrompt`/dynamic stream is the old entry point at the time of its occurrence; Current conversion main link moved to V4 command/topic, but normal WSL/server Desktop connection is still not registered for use on a replayable phone `relay_bridge`.

## Background

Desktopend Normal WSL Keep moving. `desktop-continuous` Main link. Remotely controlled, replayable, attached, and available. SSH / Docker / Bot remote runtime relay behavior remains unchanged to avoid widening the regression.

## Problem

Current user feedback is focused on normal WSL remote workspace. The main process will register this desktop link as well. `relay_bridge`.

This could lead to:

1. Remote host in `sendPrompt` \_Other Organiser `onDynamicStreamEvent`
2. Every stream of events is mirrored. `task_stream_mirror_batch`
3. Most desktop host does not need to consume it, but most Bridge will still press `eventId` Go and hold the cache.
4. WSL (a) Higher traffic under the scene, resulting in host memory inflation in a short period of time; Windows/WSL swap with VHDX And it's going to zoom in with the memory leak plus the hard drive occupancy surge.

## This time we're going to fix the border.

- Normal desktop WSL Remote Host: Not registered `relay_bridge`
- SSH / Docker Normal remote workspace: maintain existing `relay_bridge` Behaviour remains the same.
- Bot remote runtime / replayable `relay_bridge`
- Most of the realtime Bridges. `eventId` Increase fixed ceilings for recalcitrant caches as a general defence to avoid an abnormal path reoccupying memory linearly

## Authentication Point

- Desktopend Open Normal WSL Do not create workspace `relay_bridge` host
- SSH Remote workspace `relay_bridge` Registration
- Bot remote runtime retained `relay_bridge`does not affect the remote control and bot link
- Most Bridge allows old after going past the heavy window `eventId` Re-accepted, but permanent memory maintained
