# WSL Remote Workspace Proxy Auto Parsing

## Background

The network proxy configuration for the desktop is for Windows Host; WSL Remote working area Agent It's another Linux process. Yes. WSL NAT In the online mode, Agent You can't. `localhost:port` As the proxy address for Windows Host, resulting in a post-workspace connection model, MCP , or the tool network request failed. The current status is downloading remote resources into the Host Agent, which is only completed WSL Internal Agent .

## Objective

- Reuse the existing visible format of the settings page `httpProxy` / `httpProxyNoProxy` Configure.
- WSL NAT In mode, automatically convert the loopback proxy address to WSL The address of the host gateway is accessible.
- WSL mirrored mode or proxy is a non-loopback address where the original value is maintained.
- Automatically converts without scanning local area networks, without guessing ports, and maintains the original configuration as a diagnostic retreat.
- SSH Docker, server remote, desktop `desktop-continuous` With a cell phone. `web-remote-replayable` The chain stays the same.

## Non-target

- Do not add a new global proxy find or local area network port scan.
- Do not use Windows documents, shell environmental agents or complete agents. URL Logs passed to the far end.
- Do not modify the semantics of remote workspace by owner, case, queue, snapshot or delivery.
- Could not close temporary folder:%s WSL (a) The conversion of the path; Custom CA still needs to be followed up with independent design.

## Chains and borders

```text
AppSettings.httpProxy (Windows Host)
              |
              v
      WSL remote connect
              |
              +-- Host/CDN fetch: use Windows origin proxy localhost:port
              |
              +-- WSL Agent env:
                    loopback + NAT -> resolve WSL host gateway -> gateway:port
                    loopback + mirrored -> keep localhost:port
                    non loopback -> keep user configuration
```

Initialisation of connection will only pass the proxy to the visible remote runtime network WSL server command; Do Not Expand `pickRemoteRuntimeEnv(process.env)` avoid inheriting the user shell `HTTP_PROXY` Crossing the existing running environment washes borders. A remote server, and then this visible network configuration will be used for next time. Agent spawn.

## Parsing rules

1. No visible proxy: no proxy environment variable is injected.
2. Not the proxy host. `localhost`,`127.0.0.1` or `::1`: maintain original agent URL.
3. The proxy host is loopback:
   - First. WSL Inside detection of original loopback TCP Ports; Success is considered as mirrored/(b) Direct access, maintaining original values;
   - If the original address is not available, read first `ip route show default` The next jump is the host gateway; Just... `ip` Back to when default route is not available or available `/etc/resolv.conf`;
   - Route candidate rejected loopback; resolv.conf Candidates must also be a local address for the Internet or links, and avoid placing public networks/enterprises DNS As host gateway; Replace the valid gateway when found URL , keep the scheme, port, authentication and path.
4. Gateway resolution or detection failed: original proxy values are retained and automatic resolution not confirmed in the connection log; I can't stop it. WSL Server shakes hands so that the wrong network diagnosis does not block the opening of local workspaces.

The address after the auto-resolved only exists for this remote server process and for it Agent Subprocess environment, do not write back settings, because WSL The address of the gateway may change with the release.

## Security and compatibility

- Only detect what the user has configured host/port, no web scan.
- Logs only record the scheme, host, port and resolution kind of proxy resolution, and hide the username, password and path.
- Only `target.kind === "wsl"` Use of this capability; SSH/Docker/server The existing operating environment is still used.
- Remote Agent Still belongs to shared-host attachment; Desktop links maintained `desktop-continuous` Cellular links are maintained. `web-remote-replayable`.

## Test plan

- Pure functions: loopback, IPv4, IPv6, non-loopback, with authentication URL ..................................................................
- WSL Back: loopback to keep its original value when it is available; Replace when inaccessible and capable of solving gateway; Keeps the original value when the resolution fails.
- connect: Only WSL Injecting a visible proxy environment; No, I don't. `HTTP_PROXY` From Call Process Environment White List to SSH/Docker.
- Return: Existing remote asset, remote conect, WSL Lifecycle; Implementation `pnpm typecheck`,`pnpm lint`.
