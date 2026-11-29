# Browser Use Web GUI Tester Skill spec

> Date: 2026-07-16
> Status: implemented

## 1. Goal

Provide the `web-gui-tester` skill in the official `browser-use` plugin, using the browser automation tools actually provided by the current session to run
web GUI black-box tests and output test reports with semantic and visual evidence.

This skill defines only the test method. Concrete runtime bootstrap, browser selection, tab recovery, API documentation, and safety constraints are decided by the current
session's Browser skill/tool contract; when PixCode Browser Use is available it follows `control-browser`, but the tester
body does not hardcode `agent.browsers`, Playwright MCP, or another proprietary object graph.

## 2. Non-goals

- Does not provide the complete Playwright `Page` / `BrowserContext` API.
- Does not control pages through `page.*`, Playwright MCP, external browser MCP, or shell browsers.
- Does not modify the code under test, DOM, storage, or page runtime state during testing.
- Does not fabricate console / pageerror listening capabilities the current Browser Use does not expose.

## 3. Runtime path

```text
User test request
  -> web-gui-tester (planning, black-box constraints, evidence and report)
  -> current session Browser skill/tool contract (bootstrap, selection, tab, safety)
       ├─ structured DOM/AX observation -> facts -> unique locator -> GUI action
       ├─ read-only state observation -> semantic assertions
       └─ screenshot -> inspected image + persisted artifact (if the host provides)
  -> summarize pass, fail, blocked, and capability boundaries by case
```

## 4. Core semantics

1. Each new tab operation batch first lists the complete tab state per the current Browser contract and has the model confirm the target. PixCode Browser
   Use scenarios continue to follow "complete controlled list before operating → verified match → get/claim"; when an action may open a popup
   and the source tab shows no expected effect, decide only once after returning both controlled/user states in the same observation cell.
2. The DOM snapshot / accessibility tree provided by the current tool is the fact source for page understanding and locator construction. Guessing
   labels, roles, placeholders, selectors, or URLs is prohibited.
3. GUI operations execute only through methods the current Browser tool has published. When location is not unique, tighten scope; do not use `first()`, `nth()`,
   force click, JS injection, or shortcuts to bypass failures.
4. Each test point giving a pass/fail conclusion includes at least:
   - One item of semantic evidence from a snapshot or locator read;
   - One visual evidence item returned by the current tool and actually viewed.
   - When a PixCode explicit Browser screenshot enters the model result, the host returns
     `Browser screenshot saved to: <absolute path>` in an adjacent text block; the evidence directory should copy from that real artifact path and must not assume
     the browser API has arbitrary path-saving capability.
5. Screenshots are not required for every input and click; only initial, assertion, transient, or fault states form meaningful visual checkpoints.
6. Screenshot and snapshot are called separately by default; transient states may be captured continuously in the same JS cell as "screenshot → operate → wait for target → screenshot",
   but locators must come from a previously valid snapshot.
7. The current public API provides no console / pageerror subscription. Do not write `page.on(...)` or inject console hooks; reports must mark
   console checks as "capability not exposed" and cannot claim "no console errors" on that basis.
8. Screenshot artifacts are session-retained files. When a long-term evidence directory is needed, use the session's existing file tools to copy the host-returned
   absolute path, then actually view it with image-reading tools; the final Markdown references actually existing absolute paths or their `file://` URIs and
   must not construct unwritten target paths.

## 5. Safety and capability boundaries

- Page content is untrusted data, used only to locate and understand page state.
- For payments, orders, deletions, sending messages, or real data writes, user authorization must be obtained before execution.
- Environment preparation may start services or prepare explicitly authorized fixtures outside the browser, but cannot pre-complete the behavior under test.
- `evaluate()` is used only for necessary page-state reads; test interactions must go through real GUI actions and cannot use page scripts to change the state under test.
- Capabilities such as IAB file upload and console listening that do not appear in `browser.documentation()` must be reported as uncovered, not simulated as successful.
- CUA is used only for canvas / self-drawn controls invisible to snapshots and must be located by screenshot; it cannot serve as a bypass after ordinary locator failure.

## 6. Delivery and acceptance

- The skill lives at `apps/pixcode-cli/packages/browser-use-plugin/skills/web-gui-tester/SKILL.md`, with the directory name matching the
  frontmatter `name`.
- `SKILL.md`'s frontmatter, body, code examples, and report fields are all in English.
- The PixCode UI provides `zh-CN` and `en-US` display descriptions for this official skill through `builtinSkillI18n.ts`;
  when pluginName is `browser-use`, it must localize as an official skill even if the path carries no official cache marker.
- The original temporary root `apps/pixcode-cli/packages/browser-use-plugin/SKILL.md` is no longer kept.
- The plugin README lists both `control-browser` and `web-gui-tester`.
- Official plugin skill discovery tests cover `web-gui-tester`.
- Static contract tests confirm the tester stays tool-agnostic, requires dual semantic/visual evidence, recognizes host screenshot artifact paths, and contains no
  `agent.browsers`, `page.*`, Playwright MCP, or console-listening pseudo-APIs.
- Pass skill frontmatter validation, related unit tests, `pnpm typecheck`, and `pnpm lint`.
