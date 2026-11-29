# pixcode-mr CLI Authentication and Creation Contract

`setup`, `mr`, and `create` uniformly use the target GitLab host's glab login state; credential sources are managed by glab itself, and the helper does not read environment Tokens, credential files, or send HTTP requests itself.

```text
setup -> glab auth status --hostname <origin host> -> ready / installation or login guidance
mr / create -> same authentication check -> validate branch and push -> glab api query existing MR
                                             ├─ exists: return IID / URL
                                             └─ does not exist: glab api create -> return IID / URL
```

- `mr` and `create` behave consistently; `create duo <target>` and `mr --duo <target>` remain compatible.
- When authentication is unavailable, fail before pushing. Git push still uses Git's own SSH/HTTPS authentication; glab login state does not guarantee push permission.
- Query and creation both go through glab CLI and explicitly specify the same host. Creation body is passed through JSON stdin, preserving Chinese text, newlines, and shell literals, without putting tokens in command arguments.
- If glab query fails, do not continue creation; if POST errors, do not automatically retry with different credentials, avoiding duplicate creation under network uncertainty.
- If push succeeds but MR query/creation fails: exit non-zero and return a clear failure state and prefilled link. Only `created` / `already_exists` can be reported as success.
- Description standards, branch protection, DUO titles, and existing MR idempotent query remain unchanged.

Regression coverage: no push when CLI is missing/not logged in; can create when logged in without an environment Token; environment Token interpretation is left to glab; host consistency; existing MR is not created repeatedly; body escaping; query/creation failure exits non-zero; both commands and DUO behave consistently.

## Default Recommendation of Personal Access Token When Not Logged In

- When authenticated, reuse directly without logging in again or migrating credential storage. When not logged in, output the target host's PAT creation page link, `api,write_repository` permission recommendation, and `Token` login method.
- In GitLab avatar -> Edit profile -> Access / Personal access tokens (older versions may directly call it Access Tokens), create a Token: fill in name and validity period, check `api` and `write_repository`, and save it immediately after creation. The Token value is shown only at creation and cannot be viewed again from the list.
- The user enters it in glab's hidden Token input box; do not paste it into chat or write it into command arguments. Then run setup and perform read-only project access verification through glab.
- Git/API protocol and credential storage follow the current user's choices. When the current user requires keeping configuration-file storage, use glab's `--insecure-storage`; that parameter is not a default requirement for all new environments. Isolated tests use a private temporary GLAB_CONFIG_DIR and explicitly select configuration-file storage, cleaning up afterward to avoid writing to the real system keychain.
- This self-hosted GitLab Web test indicates missing `client_id`. The default Token flow does not require deploying an OAuth app; only when the user explicitly selects Web/Device are its prerequisite configurations handled.

References: [GitLab PAT creation instructions](https://docs.gitlab.com/user/profile/personal_access_tokens/), [permission instructions](https://docs.gitlab.com/security/tokens/access_token_scopes/).
