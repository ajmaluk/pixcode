# macOS Font Smooth

Sets the look look # # # interface font smoothing switch below the # interface # switch, only macOS The desktop end is visible, setting the same visible conditions for searching. Default on (unsaved and invalid values are considered to be on and saved to close). Closes without setting font smoothing attributes, as determined by the system; Enable application `-webkit-font-smoothing: antialiased`. Not all anti-saw teeth off, no. `none`.

Note: Use the greyscale smoother after opening and the text may appear more elaborate. The effects vary according to the monitor.

Do not add a separate font preview line. Switch is effective immediately and does not need to be restarted, and the theme switch does not change preferences. Change current application only DOM Smooth text, uncommitted influence Canvas, terminal, PDF Or embedding a page with its own rendering.

## Status and Platform Boundaries

```text
Switch → Native UI Store → Native localStorage
                  ├→ Root element display tag → Only macOS desktop CSS takes effect
                  └→ state: broadcast → other windows of this machine Store (anti-loopback)
Reload → read same local preferences → restore display flags
```

Repeats the existing Store preferences for durability and BroadcastService, without writing host settings, not synchronized accounts, not delivered by remote control protocol. Not macOS Desktop (inclusive) Web/Cell phones) do not use smooth fonts to display access even if the storage value exists or the same broadcast is received. CSS With your own renderer. `platform-mac-desktop` Marks as a valid border, not using remote Host OS.

## Receiving and Inspection

- macOS Desktop: Default opening, immediate change in computing style, reloading and setting searchable.
- Multiple windows: The change follows the same preference and the broadcast is not sent again.
- Windows/Linux/Web: The entrance is hidden and the legacy preferences do not affect the computing style.
- The English, English, English, English, English, English, English, Chinese, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English, English
- Desktop Candidate Example `settings/appearance/manual-review/pending/macos-font-smoothing.test.ts`; Browser acceptance and acceptance only proves that components and platform tags are isolated and do not extend to other operating systems GUI Or live cell phones.

Authenticated: macOS Desktop Run `desktop-e2e-20261111-082725-093` 1/1 By overwhelming default opening, setting search location, closing and reloading. Browser receiving and receiving switches covering real Store and skin components, multi-window broadcast loops, theme/language/widestance and non- macOS Platform marking segregation; No other operating systems tested GUI And real cell phones.

Repeatable command (this scenario does not call models):

```bash
node --test packages/ui/test/browser/manual-review/pending/font-smoothing.test.mjs
E2E_PROVIDER_HTTP_MODE=replay E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec ./test/e2e/settings/appearance/manual-review/pending/macos-font-smoothing.test.ts
```
