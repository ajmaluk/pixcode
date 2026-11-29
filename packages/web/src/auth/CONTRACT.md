# Browser Auth

This module owns the Web OAuth completion flow, browser credential storage, and login presentation. Remote and share consume the same session without storing tokens or the primary user separately.

- New logins are admitted using an attempt and starting snapshot registered under a lock, and commit a single complete record conditionally under the lock after network waits. Results from stale callbacks, cancellations, or post-logout flows do not take effect.
- Regional login same-page redirect: the initiating page saves pending state (including flow and poll credentials) before redirecting to the auth site; the callback page retrieves pending state by server state, exchanges the auth code via the backend callback, and polls the original flow. No popups are used and it does not depend on the initiating page staying alive.
- The primary identity only accepts the server canonical `user_id`; business tokens are not persisted, and profile fields do not derive identity.
- Same-origin auth changes emit events; consumers check the current JWT and revision to decide whether to drop requests and connections.
- Legacy valid credentials remain read-only compatible; browsers without Web Locks can still read and log out, without unsafely degrading to non-atomic multi-tab commits.
- See `docs/pixcode-login-rework.md` for server protocol, spec, and acceptance scope; actual legal authorization is completed by the user.
