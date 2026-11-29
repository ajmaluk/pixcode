# Built-in browser permission contract

The existing `applyEmbeddedBrowserPermissionPolicy` is the assembly entry point for the Electron partition. Initialization waits for the site permission record to be loaded, and then registers the request/check/device handler; each partition is only assembled once.

The site permissions manager holds persistent authorization, and the current policy instance holds session authorization and pending requests. Both request and check are queried according to the standard URL origin; the path and trailing slash do not change the site, and the protocol or host is isolated. Unauthorized sensitive permissions are given to the injected prompt, and unknown permissions are denied.

```text
Electron request/check → standard origin → same authorization record → allow/deny/user decision
```

Device options and persistence are accomplished through the existing desktop module. This module does not change permission cleanup, main window routing, or cross-process protocols. The current E2E entry is `packages/desktop/test/e2e/browser/permissions/browser-permission-prompt.test.ts`. The original App single test has been retired, and its independent policy boundary assertions are no longer counted for coverage.
