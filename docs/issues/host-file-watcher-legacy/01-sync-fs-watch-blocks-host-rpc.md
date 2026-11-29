# 01 - Host synchronises the call in the main thread fs.watch, one-time stuck open() let all RPC Stop!

Status: needs-triage

## phenomena

Sends the message after the session is returned from the settings page, and the interface does not react; The response did not resume until about 73 s.

## TimeSequence `desktop-e2e-20261104145522184-p3406-ab66e8833bcaced1`, macOS)

```
22:56:33.656 The session panel is remounted, Git automatically refreshes the request, and the Host recursively monitors two directories (both under the main repository .git)
              Host: await stat → fs.watch() (synchronous) → open() stuck, the main thread stopped
22:56:33.857 renderer starts sending, waiting highspeed-card.prepareTurn → No response
              (Host does not have any logs during this period)
22:57:46.835 watch #1 FAIL (73179.3ms): EINTR: interrupted system call, watch '<main repository>/.git'
22:58:04.684 watch #2 OK (91027.4ms): #1 executes its synchronous call after returning and stops for another 18 s
```

## Evidence

- Synchronize call points: `packages/services/src/fileWatcher/fileWatcherService.ts` It's... `watch()`,`watchFactory(...)` Yeah. `fs.watch`. Liebov is in macOS Sync first `open()` Directory, re-registered FSEevents, `EINTR` Annotations `open()` The signal was interrupted while waiting.
- Both calls started at 22:56:33.65, with an end time difference of 18 s, indicating that they took up the host main thread in turn.
- System log: TCC The Electron has been allowed access to the Desktop directory. `authValue=2` It's not new for the duration of the jam. TCC (a) Requests; No third-party security software is available; No other relevant records were available. `open()` Why is it stuck, not found.
- More than 140 desktops saved since 2026-10-21 E2E Run in excess of 1 s `file-watcher.watch` Only this time.

## Impact

A slow call to the file system (web disk, slow-mounted, super-large directories, system karton) will allow Host to be fully used RPC Stop: Send messages, set pages, and tasklists do not respond until this call returns.

## Direction of disposal (undetermined)

- Move the watch creation out of the host main thread; or
- Create a downgrade for listening: failure or slowness only affects Git automatically refreshing, without blocking other RPC.

## Source

2026-11-04 In development MCP Branch check, Native E2E I found it when I failed. The relevant documents have not been changed in that branch, and are not introduced in that branch; The branch is not repaired. E2E See the trigger conditions on the side. [E2E Home in the warehouse](../desktop-e2e-isolation/01-e2e-home-inside-repository.md).
