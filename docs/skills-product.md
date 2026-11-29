# Skills Product Document

## 1. Document purpose

This document defines the product design of the `Skills` capability in PixCode, with the goal of reusing and localizing the validated skill system from the sibling `z-work` project to form an implementable, operable, and extensible skills product plan.

## 2. Background and problems

The current Agent already has substantial capability in complex tasks, but there are three core problems:

- Scattered capabilities: users do not know "what can be done now";
- Experience is not reusable: team processes are hard to settle into callable capabilities;
- Context congestion: injecting all instructions at once increases token cost and reduces stability.

The core value of `Skills` is packaging "professional capability + process + resources" into discoverable, on-demand-activatable capability units, reducing prompt burden and improving task completion rate and consistency.

## 3. Product goals

- Establish a unified skill discovery and activation mechanism supporting on-demand loading;
- Support personal skills and team skills coexisting, with clear priority;
- Let skills bind scripts, templates, and reference materials to form complete workflows;
- Provide low-cost entry points in the UI (such as the input box `$` trigger) and a manageable panel;
- Ensure the activation process is auditable, authorizable, and rollback-capable.

## 4. Non-goals (current phase)

- No cross-platform online skill marketplace in v1;
- No complex billing system in v1;
- No automatic execution of high-risk external operations in v1 (user confirmation is still required by default).

## 5. Target users and core scenarios

- **Individual developers**: install and reuse skills such as "code review / document generation / release checks";
- **Team engineering**: settle team SOPs into a shared skill catalog;
- **Platform maintainers**: control quality and risk through skill governance capabilities (enable/disable/version).

Typical scenarios:

- After a new member takes over a repository, quickly execute standard processes through skills;
- When handling repeated tasks, directly call existing skill templates;
- In complex multi-step tasks, the Agent automatically judges and activates matching skills.

## 6. Terminology

- **Skill**: a directory centered on `SKILL.md`, containing metadata, execution instructions, and optional resources;
- **Skill Catalog**: the skill list visible in the current session;
- **Skill Activation**: the process of moving from "visible" to "loaded and executable";
- **Skill Scope**: the scope in which a skill takes effect, including the workspace and user levels.

## 7. Information architecture and directory conventions

Referencing z-work, the following directory conventions are adopted:

- `workspace skills`: `<repo>/.agents/skills/` (compatibility alias directory)
- `user skills`: `~/.agents/skills/`
- `extension skills`: built into extension packages (later versions)

Recommended structure for each skill:

```text
my-skill/
├── SKILL.md
├── scripts/
├── references/
└── assets/
```

`SKILL.md` is required and contains at least:

- `name`: the skill's unique identifier (recommended to match the directory name);
- `description`: trigger scenarios and capability description (used for discovery and matching);
- `body`: the execution rules, processes, and boundary constraints after activation.

## 8. Skill discovery and priority

Plugin skills use the manifest's `skills` declaration as the entry; only when undeclared is the default `skills/` used, and an empty array means
no skills are loaded. When the entry itself has a `SKILL.md`, only itself is loaded, without implicitly discovering skills in its attached directories;
sub-skills need separately declared entries. Both the settings page and the Agent observe this single-skill boundary, while personal and project skills continue to
use the original scan ranges. The Agent checks one level of subdirectories for aggregate entries, and the settings page retains its existing grouped directory traversal.

At session startup, the system loads only lightweight metadata (name + description), not the full body. During a session, added or deleted skills and plugin enable/disable and settings-page disabling take effect on the next model request; see [Skill live catalog](./skills-live-catalog.md) for the rules.

Discovery priority:

1. Workspace
2. User
3. Extension

Same-named skills override lower priority with higher priority, ensuring team rules can override personal default capabilities.

## 9. Activation mechanism (core flow)

1. The user initiates a task;
2. The Agent matches skill descriptions by task semantics;
3. On a hit, it initiates an activation request (showing the skill name, purpose, path, and permission scope);
4. After user confirmation, the `SKILL.md` body and directory resources are loaded;
5. The skill enters the session's activated state, and execution preferentially follows the skill process;
6. After the session ends, the activated state expires (reactivated on demand next time).

Design principles:

- **Progressive disclosure**: metadata first, then the body;
- **Explicit authorization**: give the user a confirmation point before activation;
- **Least privilege**: open only the access scope the skill directory requires.

## 10. Interaction design (MVP)

### 10.1 Input entry

Retain a skill entry hint in the chat input box (such as `$ for skills`), lowering the learning cost.

### 10.2 Skills panel

Provide a `Skills` panel supporting at least:

- List viewing (name, description, source, status);
- Enable/disable;
- Scope switching (workspace / user);
- Manual refresh of discovery results.

### 10.3 Command entry (optional)

Retain `/skills` command-style management capability for advanced users' batch operations.

## 11. Security and governance

- Activation audit: record the skill name, source, activation time, and initiating task;
- Risk isolation: high-risk skills require secondary confirmation;
- Version governance: when same-named skills override, show source and version information;
- Fallback strategy: on activation failure, automatically degrade to no-skill mode, ensuring the task can continue.

## 12. Success metrics

After launch, focus observation on:

- `Skill trigger rate`: the share of tasks with skill participation;
- `Skill task success rate`: the one-shot task completion rate after skill activation;
- `Average execution duration`: whether time for similar tasks decreases;
- `Repeated-operation reduction rate`: the reduction in manual steps of standard processes;
- `User satisfaction`: feedback on skill usability and controllability.

## 13. Milestone recommendations

- **M1 (basic capability)**: directory discovery, metadata injection, manual activation;
- **M2 (manageable)**: list page + enable/disable + scope management;
- **M3 (intelligent)**: automatic matching activation, activation audit, risk grading;
- **M4 (ecosystem)**: extension sources, import/export, team template marketplace.

## 14. Open questions

- When skills conflict, should a "merge strategy" be supported rather than simple overriding;
- Under multi-session concurrency, does skill state need session-level isolation display;
- How are skill directory synchronization and permission policies defined in remote mode;
- Whether automatic evaluation and ranking of skill execution effects is needed.
