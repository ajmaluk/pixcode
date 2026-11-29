# PixCode JWT Expiry hints and restart

When Host by Unified `NodeApiClient` Detected PixCode JWT When returning to 401, use Outlook logout to clean up local documents before notifying Renderer via Broadcast. Renderer uses the unified AlertDialog hint " Login expired" to write one-time restart marker after user confirmation and executes `RelaunchApp`. New Renderer consumes and removes marker on startup, enforces to `session-expired` Reason for entering the login page.

```text
401 + current PixCode JWT
        ↓
Host logout cleanup credentials and derived providers
        ↓
auth:pixcode-jwt-invalid broadcast
        ↓
Renderer AlertDialog
        ↓ User confirmation
Write a one-time restart marker
        ↓
Electron RelaunchApp
        ↓
Consume marker and enter the login page
```

Current Platform userinfo/customerInfo, enterprise pricing, group subscription details request to carry the current business access_token and return HTTP 401 or HTTP 200 + JSON Value `code: 401` This process is also reused; See the specific scope. [401 Auto-exit](jwt-401-auto-logout.md). Empty response, other business errors, normal API Key, payments/API Key management request does not include additional judgement. Web End Not `RelaunchApp`, write to marker and call after user confirmation `location.reload()`, also consume marker entry after refreshing `session-expired` Login page.
