# Terminal refresh-token errors

Status: implemented with this change.

## Product rule

A refresh-token exchange that reports the refresh token as invalid, already used, revoked,
not found, or expired is terminal. The client must clear the cached OAuth session instead of
keeping a signed-in sidebar with credentials that cannot refresh.

This matters for Supabase rotation reuse detection: a consumed refresh token returns HTTP 400
`Invalid Refresh Token: Already Used`, not 401. Before this change the error was rethrown before
userinfo validation, so the cached profile survived, the sidebar stayed signed in, and Mobile
remote control asked for a separate sign-in.

Transient failures (network errors, 5xx, timeouts) are not terminal and continue to throw so the
caller can retain the cached login until the network recovers.

## State owner

`OAuthService.restoreSessionInternal()` in `packages/services/src/oauth/oauthService.ts` owns the
session transition. `isOAuthSessionAuthenticationError()` classifies the terminal error. The
existing `logoutActiveSession()` guard ensures the cleanup only lands if the session snapshot and
generation still match the attempt that started the refresh.

The renderer's OAuth restore effect receives `null` from `restoreSession()` and clears the user;
the Mobile remote control and account menu therefore show the same signed-out state.

## Event order

```text
app start
  -> restoreCachedSessionState reads cached profile (no network)
  -> restoreSession reads snapshot, sees access token expired
  -> Supabase refresh exchange
       +-- success -> fetchUserInfo -> commitSession -> signed-in
       +-- terminal refresh-token error -> logoutActiveSession (guarded) -> null
       +-- network/5xx -> throw, keep cached login for retry
  -> renderer setUser(null) on null
```

## Acceptance

1. `isOAuthSessionAuthenticationError(new Error("Invalid Refresh Token: Already Used"))` is true.
2. The same classifier is false for `network unavailable` and HTTP 500.
3. A real startup with a consumed Supabase refresh token logs `restoreSession refresh unauthorized,
logging out`, returns `oauth.restoreSession OK`, and the sidebar shows `Log in`.
4. A transient refresh failure still throws and does not clear the cached login.
