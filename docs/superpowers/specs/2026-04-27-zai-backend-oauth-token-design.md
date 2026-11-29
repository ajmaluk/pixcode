# PixCode Backend OoAuth Token Design

## Background

The current desktop has multiple projectr OAuth structures. PixCode Login Passed `PixCodeProviderAdapter` It's a three-way street. PixCode Token interfaces with userinfo for access token. The new demand requires the desktop to open only PixCode Authorization page and receive deep link echoes; Got it. `code` and `state` Later Call From Backend `https://pixcode.uthakkan.in/api/v1/oauth/token` From Backend z.ai Change token, draw userinfo, create user and issue JWT.

The goal of this retrofit is to return the back end. JWT Save as PixCode Login token, while retaining the existing UI, Deep Link, documented storage and multiple service structures.

## Scope

- Just change. PixCode The Outlook protocol.
- Do not change account process login behaviour.
- Do not add UI entrance, do not adjust the view of the login window.
- Do not add independent login service, resume `OAuthService` With provider adapter mechanism.

## Data stream

1. UI Call `oauthService.startOAuth("zai")`.
2. `PixCodeProviderAdapter.buildAuthorizeUrl` Generate Authorization URL:
   - `https://chat.z.ai/api/oauth/authorize`
   - `client_id=client_P8X5CMWmlaRO9gyO-KSqtg`
   - `redirect_uri=pixcode://zai-auth/callback`
   - `state=<random-state>`
3. Desktop end opens the browser through the platform layer.
4. After user authorization, the system Deep link returns:
   - `pixcode://zai-auth/callback?code=<code>&state=<state>`
5. `OAuthService.handleCallback` Verifying sending state PixCode adapter.
6. PixCode Aadapter call backend:

```http
POST https://pixcode.uthakkan.in/api/v1/oauth/token
Content-Type: application/json

{
  "code": "<code>",
  "redirect_uri": "pixcode://zai-auth/callback",
  "state": "<state>"
}
```

7. Backend returns:

```json
{
  "code": 0,
  "msg": "",
  "data": {
    "token": "eyJ...",
    "expires_in": 86400,
    "user": {
      "user_id": "u_xxxxx",
      "email": "user@example.com",
      "avatar": "https://...",
      "created_at": "2026-04-27T10:00:00Z"
    }
  }
}
```

8. Client save:
   - `oauth:zai:access_token` = `data.token`
   - `oauth:zai:user_info` = Map user information
   - `oauth:active_provider` = `zai`

## Protocol Map

PixCode PROVIder configuration:

- `authorizeUrl`: `https://chat.z.ai/api/oauth/authorize`
- `tokenUrl`: `https://pixcode.uthakkan.in/api/v1/oauth/token`
- `userinfoUrl`: Keeps the configuration field but does not call this login successful path
- `appId`: Use `client_P8X5CMWmlaRO9gyO-KSqtg`
- `redirectUri`: `pixcode://zai-auth/callback`
- `legacyRedirectUri`: Retain `zcode://oauth/callback` Compatible with old deep link resolution

Token Map:

- `OAuthTokenSet.accessToken` Use `data.token`
- `OAuthTokenSet.expiresAt` Use `now() + data.expires_in * 1000`
- Backend is currently not availableresh token, not this time `refreshToken`

User Map:

- `OAuthUserProfile.id` Use `data.user.user_id`
- `OAuthUserProfile.username` Use Priority `data.user.email`, return to user id when missing
- `OAuthUserProfile.displayName` Same username
- `OAuthUserProfile.avatarUrl` Use `data.user.avatar`

## Error Handling

- HTTP Not 2xx continue by `readApiJson` Throw `ApiError`.
- Operational response `code !== 0` Consider token exchange failed, error messages preferred `msg`.
- Response missing `data.token` , and avoid saving an empty login.
- Response missing `data.user` Do not block login and follow the existing fallback profile; The reason is that this core goal is to get to the back end. JWT, the user display information can be followed up.

## Test

Update `packages/services/test/oauthService.test.ts`:

- PixCode Authorization URL Use the new authorized address and change the client id.
- PixCode Token requested JSON body:`code`,`redirect_uri`,`state`.
- PixCode Save after Login Successful `data.token` Present. `oauth:zai:access_token`.
- `expires_in` Converted to `expiresAt`, follow-up can be used to extend judgement.
- `code !== 0` And missing `data.token` It's gonna fail.

The final certification must be carried out:

- `pnpm typecheck`
- `pnpm lint`

## Documentation

Update when functionality is completed `docs/oauth/oauth-multi-provider-implementation.md`Records PixCode Login changed to backend JWT Token exchange links.
