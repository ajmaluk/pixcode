# Security audit report (2026-06-09)

## Audit coverage

- Warehouse:`/Users/dev/workspace/z-code`
- Scan objects: source code, configuration, script, sample documents, current Git tracking files, partial Git history, production relying trees.
- Focus: AK/SK Leakage, evidence storage, Electron/IPC Exposure, Web/Remotely controlled interfaces, command execution, log sensitivity, reliance on loopholes.
- Not done: real penetration test, running time CDP/Capture package validation, third-party replay service-end code audit.

## Execute Command

- `rg` Scanning rules: AK/SK, OpenAI/GitHub/Google/AWS/Slack Token, private key blocks, danger. API, IPC, CORS. Orders for enforcement.
- `git grep` Current tracking file sensitive mode scan.
- `git log -G` Git History Sensitive Mode Scan.
- `pnpm audit --prod --json` Production relying on gap audit (enhanced online).
- `pnpm lint`
- `pnpm typecheck`

## Overall conclusion

No real confidence found in the current tracking file AK/SK, a private key or a long-term key leak from a cloud manufacturer. Key styles found are mainly characterised by document placeholders, test false values and dissensitisation tests.

There are four categories of real risks that need to be prioritized:

1. 19 highs, 42 moderate, 4 lows, concentrated `axios`,`protobufjs`,`basic-ftp`,`fast-uri`,`mermaid`,`dompurify`,`hono`.
2. Release script still contains the default Docker username and default password `123456`, which is a weak evidence path that can be misused.
3. Web HTTP A servicer's. `/ws` and `/api/connect-remote` There is no authority to bind to an off-site or inverse exposure, which directly exposes local/ long-range workspace service capabilities.
4. Encrypt by `platform + homedir + username` Inspect that this machine cannot be declassified offline with the user or after the configuration file has been obtained.

## Details found

### P0: High-level loophole in production dependence

Evidence:

- `pnpm audit --prod --json` Return:`critical=0`,`high=19`,`moderate=42`,`low=4`.
- Total production dependence: 1246.

Summary of high-risk modules:

| Module       | Current Version | Path                                                                           | Risk summary                                                                             | Suggested version                        |
| ------------ | --------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ---------------------------------------- |
| `axios`      | `1.13.6`        | `packages__desktop>@larksuiteoapi/node-sdk>axios`                              | Multiple prototype vollution, surrogate leakage, request for hijacking, ReDoS/DoS        | `>=1.16.0` or the relying party upgrades |
| `protobufjs` | `7.5.5`         | `packages__desktop>@larksuiteoapi/node-sdk>protobufjs`                         | Prototype aftercontaminated code generation gadget, recursive DoS, unsafe option path    | `>=7.5.8`                                |
| `basic-ftp`  | `5.2.2`         | `apps__pixcode-cli>proxy-agent>pac-proxy-agent>get-uri>basic-ftp`              | Malicious. FTP Server triggers customer memory/response buffer DoS                       | `>=5.3.1`                                |
| `fast-uri`   | `3.1.0`         | `apps__pixcode-cli__packages__adapters>@modelcontextprotocol/sdk>ajv>fast-uri` | percent-encoded authority/path Confusion. It could affect. SSRF/path Traversal judgement | `>=3.1.2`                                |

Other moderate/low Focus:

- `mermaid@11.14.0`: CSS/HTML Injection, Gantt Dos, path `packages__ui>@streamdown/mermaid>mermaid`, Recommendations `>=11.15.0`.
- `dompurify@3.3.3`: multiple sanitizer bypass, path `packages__ui>@streamdown/mermaid>mermaid>dompurify`, Recommendations `>=3.4.0`.
- `hono@4.12.12`: JWT scheme, cookie/header, bodyLimit, JSX It's more like an injection. moderate/low, Path `apps__pixcode-cli__packages__debug>hono`, Recommendations `>=4.12.21`.
- `electron@41.0.3`: low/moderate Electron Advisory, Path `packages__desktop>@arms/rum-electron>electron`, Recommendations `>=41.1.0`.

Recommendations for rehabilitation:

- We'll run first. `pnpm update axios protobufjs basic-ftp fast-uri mermaid dompurify hono electron --latest -r` Feasibility assessment.
- Yeah. `@larksuiteoapi/node-sdk`,`@modelcontextprotocol/sdk`,`@streamdown/mermaid` This type of transmission dependency gives priority to upgrading direct reliance; Use pnpm if this cannot be upgraded in the short term `overrides` Lock patch version and run back.
- Mermaid/DOMPurify Before repairing, keep Mermaid rendering strict Sandbox or turn off untrustworthy chart rendering.

### P1: Docker Release Script Internal Default Weak Document

Evidence:

- Remotely released scripts of the old single version (deleted, historical findings of this audit retained)
- `scripts/docker-build-and-push-web-remote-control-test.sh:6-8`

Status:

- Default user name is Personal Mailbox.
- Default password is `123456`.
- Scripts only print warnings, but continue. `docker login`.

Risk:

- If registry still accepts the password, anyone who gets a script can send a mirror.
- Even if it's not working, it's encouraging. CI/Locally misuses a weak certificate and creates a "default password available" error expectation in the log.

Recommendations:

- Remove default usernames and default passwords, request `DOCKER_REGISTRY_USERNAME` and `DOCKER_REGISTRY_PASSWORD` It's gonna be filled.
- The default password path should directly fail and no further login should be allowed.
- Rotation of relevant registry account passwords and checking for recent uploads of records from mirror warehouses.

### P1: Web HTTP server exposed undiscovered rights RPC/Remote connectivity capability

Evidence:

- `packages/server/src/http.ts:80-92`:`/ws` Create a local service ChannelServer, unrecognized.
- `packages/server/src/http.ts:95-114`:`/api/connect-remote` Receives remote connection parameters, without authentication.
- `packages/server/src/http.ts:159-188`:`/ws/remote/:id` Use random id for connection, no additional identity check.
- `packages/server/src/entry-http.ts:6-7`: Default port 3030, no visible limit hostname.

Risk:

- If the server is bound to a non-loopback, port map of the container, inner-net introversion or debug environmental exposure, the assailant can be connected. RPC Services, further visits file/system/terminal/git The ability to provide services.
- `/api/connect-remote` Could be misused to initiate SSH/WSL/Docker Connectivity attempts to create horizontal detection or evidence-based exposure.

Recommendations:

- `createHttpServer` Default Visible Tie `127.0.0.1`.
- Include local random bearer token or origin-bound session token;`/ws`,`/api/connect-remote`,`/ws/remote/:id` It has to be verified.
- If the Web mode is only used for this machine development, the " no public network exposure " should be indicated in the start-up log and document and the unassembly access should be disabled in the production construction.

### P1: Encryption from fileback secret

Evidence:

- `packages/services/src/credential/providers/credentialCipherProvider.ts:23-37`
- `apps/pixcode-cli/packages/adapters/src/auth/credential-cipher.ts:87-100`

Status:

- AES-256-GCM Use random IV, the algorithm is reasonable.
- If not set `PIXCODE_CREDENTIAL_SECRET`Key by `platform + homedir + username` Producing.

Risk:

- Local malware process with user, access to configuration directory, or leaking home path/username The environment, all of which could be offline primers.
- It doesn't cost OS keychain / Electron `safeStorage` The level of protection.

Recommendations:

- Desktop side Prioritize Migration to Electron `safeStorage` or a system key-string hosting key.
- CLI/host Fallback generates at least one-time random master key, protected by OS privileges on its own, avoiding the creation of a predictable string.
- Yes, old. `enc:v1` Moves the certificate to a new version of the format.

### P2: Electron `openExternal` Existing Unverified IPC Access.

Evidence:

- `packages/desktop/src/preload/index.ts:309`
- `packages/desktop/src/main/desktopMainIpcRemote.ts:90-92`

Status:

- Renderer can be passed `window.pixcode.openExternal(url)` Sends any string to main.
- Main `shell.openExternal(url)`No protocol.
- Another webview popup path already exists `isAllowedEmbeddedBrowserNewWindowUrl` Validation indicates that the project has a neighbouring protective model.

Risk:

- What if, renderer? XSSNo, no, no, no, no. markdown/link Processing or supply chain scripts can call Bridge and may trigger unexpected protocol processors.
- Impact Electron/OS The protocol handles the strategy limits, but the last one should be done in the main process.

Recommendations:

- Unanimously achieved in main process `openExternalSafe(url)`, only allowed `http:`/`https:`, if necessary, allows the project to define the self-defined type link that is clearly required.
- Play warn logs for rejections, but do not record complete sensitivity URL query.

### P2: Web Remote Control 2D URL Carry `passHash`

Evidence:

- `packages/shared/src/web-remote-control.ts:254-283`
- `packages/desktop/src/main/webRemoteControlRelayAuthProvider.ts:17-22`

Status:

- `passHash = sha256(password)`2-D code parameter `hash`.
- Follow-up protocol program used `HMAC-SHA256(passHash, nonce|role|deviceSid)`.

Risk:

- `passHash` Actually... bearer-equivalent secret, instead of non-available normal Hash; Two-dimensional amplifications, browser history, proxy logs, and referer leaks may have enabled the attackers to obtain reusable matching documents.
- Existing `resetPairing`/`leaked-qr` Semantics, which means the leak was considered, but... URL Query still expands the leak.

Recommendations:

- Take the long-term in the 2D code. `passHash` Change to short-term one-off pairing token, successful pairing by relay/device Consultations or the issuance of durable evidence.
- Set 2-D code expiration time, relay enforce verification `t` and single consumption.
- Clean up the address bar as soon as the moving end enters `hash` parameter.

### P2: Debug the Hono server global CORS

Evidence:

- `apps/pixcode-cli/packages/debug/server/index.ts:29-31`
- `apps/pixcode-cli/packages/debug/server/index.ts:107-119`

Status:

- Default host Yes `127.0.0.1`It's a good design for risk reduction.
- `app.use("*", cors())` Debug All API Open cross-source access.

Risk:

- If the user passes `host=0.0.0.0` or inverse exposure debugging server, accessible on any web page traces/network Capture information.
- debug API It includes sensitive debugging assets such as track, network request, CA profile.

Recommendations:

- CORS Default allows only UI origin; Call for visible token when exposed to non-loopback.
- Yeah. `/api/network/ca.pem` These sensitive endpoints add local token or start-up random secret.

### P3: Current Local `.env` With real OpenAI API Key, but not followed by Git

Evidence:

- `.gitignore` Ignored `.env`.
- `git ls-files` Not Contained `.env`.
- Local `.env` Existence `OPENAI_API_KEY`Fifty-six. The original value is not recorded in the report.

Risk:

- Not currently in the library, but there are real keys in the local workspace; Follow-up copying, packing, log output or manual submission may still leak.

Recommendations:

- Confirm whether the key is still needed; Do not need to immediately remove or relocate to system proof storage.
- If key has been used for testing or may be exposed to terminals/logs, rotation is recommended.
- Hold `.env` Neglected; Add `.env.example` only write placeholders.

### P3: Git was submitted in history `.env.production` Position. OSS Fields

Evidence:

- `.env.production` Currently contains only production link constants and open client id, and no longer saves the current product environment selection.
- `git log -- .env .env.production .env.local .env.e2e.local` Shows the history five times.
- Historical submission `60345957e` It's... `.env.production` Previously included `OSS_ACCESS_KEY_ID` and `OSS_ACCESS_KEY_SECRET`The length is seven, the masked form is the same. `yo***ak` / `yo***sk`It's more like a placeholder than a real one. AK/SK.

Risk:

- No real at this time. OSS AK/SK, but environmental documents were included in the version history, indicating that sensitive configurations were allowed into Git.

Recommendations:

- If these values cannot be confirmed as absolute placeholders, they are still treated and rotated as leaks OSS Proof.
- Add secret scanning pre-commit/CI, e.g. gitleaks or trufflehog.

## Confirmed positive control

- `.gitignore` Ignored `.env`,`.env.local`,`.env.*.local`.
- Logs export sensitive field desensitization logic, overwrite token, autoration, password, apikey, URL Query wait, and there's... UTF-16 Related bugfix comments and tests.
- Electron, main window open. `contextIsolation: true`,`nodeIntegration: false`.
- Webview popup path already exists URL Allowlist and window open policy.
- Remote SSH Password/Passphrase is saved through credit service and does not write directly to workspace history.

## Validation Results

- `pnpm lint`: pass, 0 error, 74 warning (both with unused variables/imports, etc.).
- `pnpm typecheck`: Adopted.
- `pnpm audit --prod --json`: failed exit code 1 due to a loophole; The network audit successfully returned the list of loopholes.
- `git status --short`: Clean before audit; The present report is submitted as an additional document.

## Recommended priority for rehabilitation

1. Reliance on loopholes: priority `axios`,`protobufjs`,`basic-ftp`,`fast-uri`,`mermaid`/`dompurify`.
2. Delete the Docker release script default weak certificate and rotate the related registry account.
3. Here. `packages/server` HTTP/WS The entrance is accompanied by local bindings and clearances.
4. Modifys credential master key: from extrapolation fallback to system key string or random master key.
5. process unverified `openExternal` URL Agreement.
6. Web 2-D code change for short-term one-time token and clean-up URL query.
7. CI add secret scanning, stop `.env*` And high-key access to the warehouse.
