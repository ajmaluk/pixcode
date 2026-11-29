# PixCode JWT Expired recertification

## Status

- This text defines the desktop and webends on `pixcodejwttoken` The semantic is restored after the expiry of the certificate.
- `pixcodejwttoken` The signature and the final validity of such signatures remain the responsibility of the service provider; Client parsing only JWT `exp`, to avoid the resumption of an apparently expired local session.

## Problem

Old Cache Use `user_info` Restore login display, check only `pixcodejwttoken` Whether it exists or not, not checked. JWT `exp`. And so... JWT After expiry, UI still shows login, but balances, models and other business requests continue to carry expired documents and fail.

Old. `useTokenRefresh` Only the echoes are exposed, no actual listening; 401; In the meantime, Z. AI / account program not available for renewal `pixcodejwttoken` , the client must be re-logged back on when it has been confirmed that it has expired.

## Product syntax

Cache session returns to three structural states:

- `authenticated`: Cache user complete, and JWT Could not close temporary folder:%s
- `signed-out`: No complete cache session; Do not display an expired hint.
- `reauthentication-required`: JWT Valid. `exp`, and has expired at the current time (including clock deviations).

JWT Could not parse or missing `exp` At that time, the client could not prove that it had expired and continued to process the compatible cache; The service provider may still reject it in a follow-up request. The service-end 401/403 unified invalid broadcast is a follow-up independent exercise and does not spread to all providers with a string matching in this restoration.

## Status and time series

```text
Persisting OAuth sessions
        |
        v
Read user_info + pixcodejwttoken
        |
        +--Incomplete session -----------------------> signed-out
        |
        +-- JWT no exp available / not yet expired --------> authenticated
        |
        +-- JWT exp expired
                |
                v
        Review provider, user_info,
        Whether pixcodejwttoken and session generation still match the read snapshot
                |
                +-- Snapshot changed (new login/provider switch)
                |       |
                |       v
                | Discard old cleanup and reread current session
                |
                +-- snapshot is still consistent
                |       |
                |       v
        Atomic cleanup of active provider, OAuth token,
        pixcodejwttoken and cache user_info
                |
                v
        Do your best to clean up derived Coding / Start Plan provider
        (On failure, only warn will be recorded, and the old login state shall not be restored)
                |
                v
        reauthentication-required
                |
                v
        The UI displays "Login has expired, please log in again"
                |
                v
        The user clicks "Log in again" -> Welcome login page
```

## Interactive constraints

- Authentication expired is not a voluntary exit of the user and does not show " confirmation of disconnection " or double confirmation of a running session.
- The clean-up of authentication takes place before the reminder box is displayed; The hint box cannot be used to continue the old JWT The jamming point.
- The user clicks " Re-entry " to open the existing Welcome login portal without triggering an active exit from telemetry or App relaunch.
- Provider, you can only turn the door off when you open it. `startup-provider-required`; I can't. `open=false` Overwrite JWT Expired process written to `session-expired`.
- The same start-up recovery displays a maximum of one expiration hint.
- Desktop Root uses AlertDialog to support harmonization between Chinese and dark themes; Web Login Access Cleanup Expire localStorage Then go straight back to the login page and do not restore the false login.

## Process and multiple-end borders

- Local Host OAuth service is the authority of local OAuth documents on the desktop owner; Renderer only uses the results of a structured recovery.
- Web Login Using Browser localStorage, but repeats the same JWT `exp` Find semantics.
- Remote workspace does not create independent authentication status; Expiry processing without modification task/session, relay, sstream, snapshot or owner.
- This change is the same. `desktop-continuous` and `web-remote-replayable` Message link.

## Authentication requirements

- Expiry JWT Can not restore cache to user and clear the OAuth conference file.
- Unexpired JWT Continues to restore the cache user and does not request remote userinfo at startup.
- None `exp` History/test token to be compatible.
- Delivered provider returned when cleanup failed `reauthentication-required`.
- Do not clear new login or new transition documentation when the expired restoration goes hand in hand with the new Oouth callback.
- Web localStorage Expiry in JWT Cleared and does not restore users.
- UI. Yeah. `reauthentication-required` Displays a hint to confirm before entering the login page.
