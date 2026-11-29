# PixCode CLI User Guide

This guide is intended for people building CLIs from open source repositories, focusing on non-interactive invocations, extended configuration, and task evaluation. The TUI started without parameters can also be used for interactive operation. This article is maintained along with the source code; do not judge that two builds have the same capabilities based solely on the `0.16.x` version number.

## Where to start

1. [Quick Start](01-quickstart.md): Source code construction, executable file, self-test and first call.
2. [Command line reference](02-cli-reference.md): parameters, output format and exit code.
3. [Configuration](03-config.md): running configuration, personal model configuration, old configuration migration and environment variables.
4. [Tools and Review Configuration](04-tools.md): Tool visibility, non-interactive restrictions and review boundaries.
5. [Permissions](05-permissions.md): Permission mode, denial behavior and execution evidence.
6. [Session](06-sessions.md): New, recovery, target, usage and persistence.
7. [MCP](07-mcp.md): Connect to external tool services.
8. [Skills](08-skills.md): Skill discovery, calling and custom commands.
9. [Hooks](09-hooks.md): Lifecycle scripts and workspace trust.
10. [Plugins](10-plugins.md): Installation, market, local plug-ins and data directory.
11. [Instructions and Memory](11-memory.md): `AGENTS.md`, memory isolation and retrieval.
12. [Troubleshooting](12-troubleshooting.md): Startup, configuration, permissions and output issues.
13. [Batch tasks and operation records] (13-automation.md): Reproducible operation, result judgment and trajectory export are possible.

## Version and Verification

Save at least `pixcode --version`, `pixcode doctor --json`, build commit number, or binary SHA-256 per run. Record the plugin version, model ID, model configuration, and task workspace. The model catalog or plugin marketplace may be updated independently, so the same CLI version does not equate to the same running conditions.

This guide describes the current source code interface. Older builds may be missing `--workflow-mode`, or still use the old model configuration. First use a small self-test in the corresponding chapter to determine capability; `--help` may not display all parameters supported by the parser, and cannot be determined solely by the help text.

The date of this verification is 2026-10-14. For the specific verification scope and unverified items, see [Run Record] (13-automation.md#Verification Scope).

## Scope of open source builds

Source code construction requires the workspace dependencies and running resources of this warehouse. Don't just copy `pixcode.cjs` and assume that plugins, model configurations, and native tools are all available. Computer Use uses placeholders in open source exports and cannot claim that open source builds have full native desktop control capabilities. Browser Use is an independent capability and still requires available Chrome/Chromium and corresponding plug-ins.

The service address, API Key, model ID and absolute path in the example must be replaced with their own values. The example does not provide usable credentials. General model interface configuration and account login are different entrances, and should be selected according to the actual provider used.
