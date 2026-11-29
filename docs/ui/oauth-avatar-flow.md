# OAuth Headshot Access

This set of realizations sends login headers and user information from the provider end to UI.

## Data stream

1. Provider `fetchUserInfo()` Read third party `userinfo` Interface.
2. projecter write header addresses `OAuthUserProfile.avatarUrl`.
3. `OAuthService` Take it. `OAuthUserProfile` Convert `UserInfo` Keep `avatarUrl`.
4. `WorkspaceSidebarFooter` Use `AvatarImage` Renders the head image and returns to the initial or user icon when loading failed.

## Current provider map

- account provider: `userData.avatar` -> `avatarUrl`
- PixCode: `userData.picture` -> `avatarUrl`

## Constraints

- When the old login state saves only the user name, the header field is defaulted without prejudice to the restoration of the login.
- New provider needs to confirm the userrinfo response header field name before filling it in `OAuthUserProfile`.
