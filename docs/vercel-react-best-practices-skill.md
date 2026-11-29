# Vercel React Best Practices Skill

## Background

The project-level Agent skills directory adds Vercel's official `react-best-practices` skill, used to reference Vercel's performance optimization rules when writing, reviewing, or refactoring React / Next.js code.

## Source

- Repository: `vercel-labs/agent-skills`
- Path: `skills/react-best-practices`
- Skill name: `vercel-react-best-practices`

## Installation Location

Installed inside the project:

```text
.agents/skills/react-best-practices
```

This way the skill is version-managed with the project and does not depend on an individual developer's global `~/.codex/skills`.

## Usage Boundaries

- Applicable to tasks related to React components, Next.js pages, data requests, bundle optimization, rendering performance, and re-render optimization.
- When modifying `packages/ui` code, the UI, logging, internationalization, and multi-end compatibility constraints in the project root `DESIGN.md` and current `AGENTS.md` must still be followed preferentially.
- This skill only provides React / Next.js performance practice references and does not replace project-level constraints such as project architecture boundaries, remote control flows, and Workspace Identity.
