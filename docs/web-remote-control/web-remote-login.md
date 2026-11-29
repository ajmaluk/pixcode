# Web Remote Login V2

`/remote/v4` The only official phone remote control. OAuth/Two-dimensional code entrance. Relay V2 is used only on mobile phones; `/web-remote` and their callbacks and waiting pages, remoteControlToken/relayOrigin Bootstrap has been removed. Normal Web + Server `/ws`,`/ws/remote/:id` No change.

## Entry and accreditation

- `code` / `authCode` + `state`(or Outlook) `error` + `state`) Prefer existing renderings `WebCallbackPage`. Area login (%1)`zai` / `zai_cn`) By Service `state` Take out the pending, transfer the authorization code to the back and re-examine the original flow; Account programr used login to check nonce and switch token. Both are written in the same source. localStorage, return place safe jump address. See the rules.[Region Login Same Page Jump](#region-login-same-page-jump).
- OAuth returns the address to build an endpoint origin `/remote/v4` Base address, maintain co-source remote control before login URL It's... `app_version/sid/mid/name` Parameters (empty and coded device names). Do not copy unknown parameters, old documents, history code/authCode/state/error or fragment; Share login to maintain an independent return address. Z. AI Use `redirect_uri`, account program `redirect`, authorizes origin to follow the construction of the environment.
- `WebAuthService` Adopted at the launch of the authorization `BrowserOAuthCredentialRepo` Keep this login (nonce, provider, full callback address) at the same source localStorage, distinguished by nonce. Recall only to remove the nonce of the state, remove and delete, and exchange the record with the address token; Record Times Not Found CSRF Failed, no request token and no changes to other records. No echoes with authorized parameters URL Spell token requested address. I'll see you at the border.[Back to other tabs in the same browser](#back-to-other-tabs-in-the-same-browser).
- None JWT Shows desktop-consistent Z. AI / account processor two OAuth entrances Z. AI In advance, use desktop equivalent icons, connect scripts and global/China labels) to suggest the use of the same platforms and accounts as computers. Apply logo icons (40px, decorative pictures) to the desktop title bar on the left of the header of the log card, and to the right is "PixCode"Branch text and title; Stops the use of letters in color squares. Device List Page with 20px version of the same logo on the scrutinised placeholder page PixCode" text, see [Device List Specification](./relay-v2-pairing.md#list-layout-and-text-line-frames). Disables both buttons after selection, and the selected program is passed into the existing WebAuthService by the entry set; Call back to pending certificate exchange and save. No increase API Key entrance, because remote control requires account identification; The two-dimensional code does not carry proof or extrapolate to log-in platforms.
- None JWT , the current rendering login page; appReturnTo Complete as Current URL. Safe Back Jump Keep Only Same Source `/remote/v4`,`/remote/__test__`(all with tail slash) and existing share path, query white list is app_version/sid/mid/name.
- Yes. JWT Yes. SID Directly apply for technical token and connect V2; None SID and then read the device at the current account, most recently SID Online, directly connected; Recent SID Not online but the same computer (recently) MID) is connected directly to an online connection when there is only one online connection; Display the device list otherwise (rules below)[Drop Point](./relay-v2-pairing.md#Attribution and refresh of landing point status)). Offline devices are not available; Select online device to write back sid/mid/name/app_version , support manual and backstage refreshing. Displays the current login account number and platform under the heading of the device page, and " Switch " opens the switch account confirmation window below.
- Token 401 clears local sessions and returns to the gate, without confirmation; User manual "toggle account" needs to be confirmed before the session is cleared and the current one is maintained URL. AUTH_FAILED Do not try again as a web error indefinitely.

### Manually switch account confirmation

Device List Pages With `device-not-owned` The "toggle account" of the failed page shares the confirmation of the bullet window. It's entitled "Toggle account number? ) indicates that "the account number of the current mobile phone page will be withdrawn and returned to the login page. The computer is still on the login. , the operation is " Cancel " on the left and " Exit and Switch " on the right. You will sign out of this mobile web session and return to the sign-in page. Your computer will stay signed in.","Cancel" / "Sign out & switch". button, and no dangerous red.

(a) The bullet window switch is held only by Dialog, which shares the confirmation component, and does not copy the authentication status; UI Passed `@pixcode/ui/dialog` Sub-routines open to existing Dialog originals, Web Layer ComboBook and Trigger buttons, confirming the buttons are reused `WebRemoteControlEntry.switchAccount()`. The default focus is being cancelled and confined to the bullet window; Click to cancel, mask or press Esc to close, focus back to the entrance button. (a) Confirm that the documentation is not clear, that the view of the entry is not changed, and that the list request is not cancelled; Confirm and continue with the original exit and URL Retain the logic. 401, JWT Missing, e.g., automatically invalid paths without this bullet window. Desktop consinouous/ cell phone restores the boundary to the same.

```text
Manual entrance → Dialog opens (still logged in)
             ├─ Cancel / Mask / Esc → Original page (still logged in)
             └─ Exit and switch → Entry.switchAccount → reset → auth.logout → login page
Authentication failure ─────────────────→ Entry.switchAccount → reset → auth.logout → login page
```

Acceptance and acceptance: both manual access points cover open, cancelled, masked, Esc, confirmed; Cancel the maintenance of the documents, URL and original page, confirm the receipt of the mobile phone page and return to the log-in page and keep it URL;401 does not show bullet windows. Browser Verify Overwrite 390px / 1024px, PixCode Light / PixCode Dark, Chinese and English, check focus restored, Tab limits, buttons can reach no horizontal spills. Back in the day. `webRemoteControlSwitchAccount.test.ts` With pending `remote-login-v2.mjs`(MC01); Controlled browser evidence is not a substitute for real mobile phone OAuth acceptance.

2026-09-22 Local validation: the related single measurement 4 files 39 passes and the login access browser returns 75 passes; Confirms that the group 16 configuration was passed after the split and re-intercepts animated bullet window openings of the no-go field. The screenshot and the item-by-line results are in `.tmp/remote-login-v2-e2e/`. typecheck, Lint (60 already warning / 0 error), architecure, desktop E2E typecheck and change code format checks pass; Web/UI Not yet included in the manual approach, with the border being checked for re-entry by the above-mentioned components. Could not close temporary folder:%s

## Storage & Borders

`BrowserOAuthCredentialRepo` is the only boundary to authenticate, continue using pixcodejwtttoken, oauth: zai: access_token, oauth: zai: user_info, oauth: active_provider And there is already an account processer; Ongoing login login usage `oauth_pending_logins`.(a) is deemed to be unrecorded after the session has been cleared with missing or expired; Clears the login certificate or exits the login login in progress. Pre-formatting read via WebAuthService JWT, does not copy the authentication cache; Token does not last, does not enter QR, log or business payload.

## Develop Callback Forward

`VITE_DEV_ORIGIN=http://192.168.x.x:5173` The net. `/remote/v4` Writing to Oouth state.return_to, and retain the same set of remote control parameters. The deployment is only visible. `VITE_WEB_REMOTE_ALLOW_DEV_RETURN_TO=true` It's only for forwarding. \_Other Organiser code/error/state, nonce validates the exchange with the token ultimately executed from the same source as the initial login. There is a shared callback path that continues to support. Vite Special Agent `/api/v1/oauth/token` and `/api/v1/remote` Go to the current build endpoint, at normal `/api` Agent before.

Full time series, error mapping, chronology and acceptance matrix [Relay V2 Phone Access and Recovery for First Time](./relay-v2-pairing.md#first-time-mobile-phone-access-and-recovery-05).

Local `pnpm dev:web-remote-control` Keep Vite root base, the default desktop 2D address synced to `http://localhost:5173/remote/v4`; Use cell phone debugging `PIXCODE_WEB_REMOTE_CONTROL_URL` Point to the same path that is accessible and configure the corresponding path `VITE_DEV_ORIGIN`. Avoiding use not on the Oouth back-to-back whitelist `/remote` Alias lost. SID.

### Login jump at the independent test entrance

Reservations `/remote/__test__` The test resource chain uses the same login door. It's allowed login source and return path, OAuth echoes still as `/remote/v4`; Do not expand the callback white list. Keep test links when initiating authorization app_version/sid/mid/name, restores the original test path and parameters after the return has been successful. Re-entry after cleaning sessions follows the same rule.

```text
Before repair: __test__ scan code → login → source rejected, callback has no parameters → safeReturn=null → /remote/v4
After repair: __test__ scan code → /remote/v4 callback with scan code parameters
                     → Original credential owner verifies nonce and replaces token → Original __test__ link → V2 pairing
```

Receiving and Inspection Reuse ML04:`/remote/v4` and `/remote/__test__` × Z. AI/account provider × 390px/1024px x Initial login/401 re-entry, affirming that the actual authorization to return to the retention parameters, token requests to use the original redirect_uri, return to the original entrance and complete the match. Single-scale coverage of end-of-entry slash, external area and unknown path rejected, sensitive query/fragment Dismissed, and the retraction list is not expanded. Desktop continuous, mobile replayable with business owner unchanged.

Testing resource deployment still requires co-sources `/remote/v4` The return page contains the return path rule, and the corresponding version is loaded with the gateway. Controlled browser returns without replacing the real Oouth white list, gateway and test mirror connection.

2026-09-20 Local validation: six new returns failed prior to the restoration and 50 documents totalling 3 documents were passed after the restoration of codec, WebAuthService and the entrance; Pending Browser returns 59 passes, including the 16 groups above ML04 Login path, results with 32 entry charts `.tmp/remote-login-v2-e2e/`.typecheck, desktop E2E Typecheck, Lint (61 warning/ 0 error), Architecture and format checking to change the code are passed. (a) Tests using existing dependence (Vitest 4.1.4, lock 4.1.7); Lock dependency was not re-engineered and no real OAuth, real machine or deployment coupling was performed.

## Double Platform Login Return

```text
Before repair: login page single button → entry is not passed provider → WebAuthService default zai
After repair: On the login page, select zai/account-provider → enter provider + original scanned code URL
        → WebAuthService / BrowserOAuthCredentialRepo save nonce, pending provider
        → Corresponding platform authorization → Original owner verification callback and stored credentials → Original scan code URL → Relay verification account ownership
```

(a) The proofs owner, storage key and nonce check remain unchanged; Desktop connects, restores and runs the desktop consinuous / mobile phone unchanged. Already Web login continues to be available, toggle account number and 401 to return to the same double platform door.

Receiving and Inspection Reuse `packages/web/test/e2e/remote-control/authentication/manual-review/pending/remote-login-v2.mjs`:

- 390px / 1024px × PixCode Light / PixCode The Dark x displays two portals in Chinese and English, in order, the name of the platform and the labels correspond to the desktop.
- The two platforms validate clicks, authorized parameters, pending programr, token request programder, stand-alone certificate key, original sweep address jumpback and triminal matching; acount program used authCode Call back.
- Switch to account program when account attribution failed, and re-select the platform after 401 to keep the original device URL.
- Builds an account program for configuration tests over test / description; Real third-party authorization is linked to the real machine sweep code separately, and local controlled responses do not mean that online acceptance has been completed.

## Replay Save Scanning Parameters

```text
Before repair: versioned code scanning URL → WebAuthService → fixed callback /remote/v4 → gateway loading latest
After repair: Versioned code scanning URL → WebAuthService → callback with app_version/sid/mid/name
                       └→ BrowserOAuthCredentialRepo Save this address
       → The gateway loads the page according to app_version → Verifies the nonce of the original owner → Exchanges the saved address for token
       → Clean pending address → replace security app_return_to → Original V2 pairing link
```

Reuse ML04 Example for browser: Both platforms x Cell phones/widescreens are actually authorized URL Retrieves the call address, asserts that the scan parameters are fully preserved, then navigates after adding the authorized parameters, and checks that the redirect_uri requested by token is consistent with the authorization. Single Supplement Unicode/Empty, unknown and historical authorization parameters removed, page recovery, nonce failed, old pending sessions compatible and net forwarding. This change only concerns Web Outlook; Desktop login, continuous/replayable No change with business owner. After publication, a real machine is required to verify that both platforms allow and retain the return addresses with query; The lack of access to app_version is still dependent on the late, which does not allow for claims of restoration of old resources on the line.

## Back to other tabs in the same browser

Some of the mobile browsers return to and from the OAuth and are not in the initial login tab or are reconstructed after the tab has been systematically retrieved (e.g. by cutting to the SMS App for login). Login records that used to exist only on the start page sessionStorage, can't read it back to the page, just token's front page CSRF Test failed"; The point "re-entry" will still fail in the same environment, and the browser will be changed to complete it.

```text
Before repair: Tab A writes sessionStorage[A].nonce=N → provider login → callback falls on Tab B / Tab A after reconstruction
        → sessionStorage is empty → null≠N → CSRF failed (no token requested)
After repair: Tab A writes localStorage.oauth_pending_logins += {N, provider, redirectUri}
        → Provider login → The callback falls on any tab page of the same source → Take out and delete N corresponding records → Change token → Safely jump back
```

- Records are differentiated by nonce, multiple tabs are launched simultaneously without each other 's login; The most recent article 5 is retained, and the login for relinquishment does not accumulate indefinitely.
- Nonce is still random, common-sourced, only available once. Nonce of the state refuses when records are not available and keeps other records.
- Turnback to another browser App still refuses: the browser has no current login, this is CSRF Verify the results.
- Do not read old versions written in sessionStorage It's... `oauth_pending_nonce` / `oauth_pending_provider` / `oauth_pending_redirect_uri`. Gateway Press `app_version` The same version of the directory is loaded for the start-up and call-back pages, and only those login that is ongoing at the time of the deployment switch will be affected and the user will be able to re-enter.

Receiving and Inspection:`browserOAuthCredentialRepo.test.ts` Covers the tab to retrieve, only to match, remove or delete, bar ceilings and damage records; `webAuthService.test.ts` Override empty callback page sessionStorage , when the two platforms have finished login, and the nonce does not request token when the match is not matched, and keeps records, and the two tabs are login in parallel. Browser Return `remote-login-v2.mjs` ML07 Finish the callback on the new tab page of the same browser, affirming token request parameters, jumpback pairing with terminal. Controlled browser evidence is not a substitute for real mobile browser acceptance.

## Region Login Same Page Jump

3.18.0-3.18.2 Regional login `window.open` Opens the authorized new tab, page in question. App Internal Browser `window.open` Back `null`, replace the current page, or suspend the original page in the background and login failed. 3.17.2 Jump on the same page, no problem.

```text
Before repair: Login page → window.open(about:blank) → init → Pop-up window navigates to the authorization station (redirect_uri=server callback)
        → Original page polling → User manually switches back to the original page → Submit
        ✗ The pop-up window is null / the original page is replaced / the original page is paused in the background
After repair: login page → init → localStorage pending += {flow, poll credentials, state, bounce address, expiration}
        → The current page jumps to the authorized site (redirect_uri=/remote/v4?app_version&sid&mid&name)
        → The callback page takes out pending according to state → GET /api/v1/oauth/cli/callback/{provider}
        → Poll the original flow → ready → Submit within the lock → replace jump address
```

- Only depend on page jump and co-source localStorage, does not rely on bullet windows or the original page to survive. The same is done when you return to another tab of the same source.
- Rewrite Only `redirect_uri`; Authorized stations, `client_id`,`state` No change. The authorization code is converted from the back end.
- Keeps waiting after the login page jumps. Can be cancelled before jumping; Clear this item when canceling or failing with pending.
- Session submission, Web Locks, exit and cross-label failure rules remain unchanged. Full design and production validation evidence available[Delegation of authority on the same page](../pixcode-login-rework.md#same-page-authorization-2026-11-16).
- Production sharing page by independent portal `packages/web-share` Offer `/cn/share/*`,`/share/*` The same rules as the complete Web entrance:
  - Login entrance to pass the aborted signal. `WebAuthService.startLogin` And return it promise. This way cancels before jump can take effect and failures can be shown.
  - Use back to render `WebAuthService.resolveCallbackReturnTo` Determines the "re-entry " address. The state of the area login is from the service, does not contain a jumper address, but can only be read from the pending.

Receiving and Inspection:`regional-login.mjs` Medium remote/share × CN/Global x 390/1024 x combination of deep themes assert that the current page jumps to the authorized station, `redirect_uri` Retrieve the Web address and keep sweep parameters and do not open new pages; Synthetic Authorised Station Belt `code/state` Upon re-entry, the back end is confirmed. code/state, session writing, jump back to the original address. Border scene coverage `window.open` Unable to log in, cancel before jumping, replace with new cross-label session, old account program echo, unknown state, expired pending. Share scenes `share-cancel`(cancelled before jump) with `share-retry`(Re-entry back to the original sharing page after the failure of the authorization) running simultaneously at two entry points; Settings `REGIONAL_ENTRY=web-share` It's only about sharing and sharing and these two scenarios. `REMOTE_LOGIN_E2E_ORIGIN` Point `web-share` The dev server.
