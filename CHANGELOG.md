# Changelog

All notable changes to PixCode are documented in this file. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). This file is generated from
`docs/releases/changelog.json` by `pnpm release-notes:sync`; edit the JSON instead.

## [1.0.2] - 2026-12-07

### Updates you can see and control

PixCode now updates itself from the app or the terminal, shows what changed after each release, and brings interactive visual routing, clearer settings, and hardened desktop syntax highlighting.

#### Features

- Update PixCode CLI from the terminal with `pixcode update` or from inside a session with `/update`, including `--check` and `--json` support.
- Check, download, cancel, and restart updates from Settings → Software update, with the running version, latest version, and last-checked time in one place.
- See a "What's new" dialog once after updating, listing the release's features, improvements, and fixes with a close control.
- Browse every release on the website `/changelog` page, grouped by features, improvements, and fixes, with a visible release version on `/downloads`.

#### Improvements

- Installed CLI releases remember their update feed, verify SHA-256 checksums, switch the `current` release link atomically, and keep the previous release for rollback.
- Headless `pixcode -p "/update …"` answers locally with proper exit codes instead of starting a model turn.
- Concept explanations and visual/diagram requests on desktop automatically route to interactive visuals, while the draft empty state reuses the animated PixCode orb.
- Settings pages separate `Custom` user resources from plugin-provided items, improve control accessibility labels and high-permission contrast, and give the agent clear PixCode attribution.

#### Fixes

- Updating can no longer downgrade a newer installation, leak a stale update lock, overwrite an existing release, or accept unsafe archive paths.
- Fixed desktop syntax highlighting and file previews failing under CSP by allowing `'wasm-unsafe-eval'` for bundled Shiki WebAssembly without enabling `eval`.
- Fixed interactive quiz/flashcard directive parsing and dangling markers, and prevented `Write`/`Edit` from saving native directives as files.
- Fixed first-launch failures after installing a CLI release missing its built-in provider catalog, and rejected impossible dates in changelog validation.

## [1.0.1] - 2026-12-03

### Hardened runtime, direct downloads, and interactive chat

PixCode v1.0.1 adds direct platform installer downloads with SHA-256 verification, native interactive quiz and flashcard cards, and stronger runtime and release build resilience.

#### Features

- Direct platform download links and `SHA256SUMS.txt` verification on the website and in GitHub releases.
- Native interactive quiz and flashcard cards with dynamic structure visualizations in chat.

#### Improvements

- Hardened rate-limit (429) failure classification, streaming recovery, and clean session title generation.
- Updated built-in plugin catalog and Windows/Linux release build resilience.

#### Fixes

- Fixed Gen UI card state updates and prevented native quiz/flashcard directives from being written as files.

## [1.0.0] - 2026-12-02

### First public release

PixCode Desktop and PixCode CLI arrive together: an open-source AI agent for work and code that runs on your machine with your own model keys.

#### Features

- PixCode Desktop for macOS, Windows, and Linux, plus the PixCode CLI and terminal UI.
- Bring your own API key for OpenAI, Anthropic, Google, DeepSeek, OpenRouter, Groq, Ollama, LM Studio, and custom endpoints.
- Workspaces, sessions, goals, subagents, and reusable skills.
- Built-in plugins, MCP servers, and computer-use and browser-use automation.

#### Improvements

- Remote workspace access and mobile remote control from the desktop host.
- Conversation sharing, project memory, and session archives.
