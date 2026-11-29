# PixCode Feedback Tickets Skill Spec

## Goal

Add the workspace skill `pixcode-feedback-tickets`, so the Agent can safely query, read, update, and close feedback tickets through the PixCode feedback ticket Agent API.

## Source

The API contract comes from the Feishu document "PixCode Feedback Tickets Agent API Skill", at:

`https://internal-docs.example.invalid/redacted`

## Skill Location

It is placed in the project-level skill directory:

`/.agents/skills/pixcode-feedback-tickets`

The project-level directory is chosen rather than the global directory because this skill is bound to the PixCode feedback ticket domain, status transitions, and project handling process, and should be loaded with the PixCode workspace.

## Trigger Scope

It triggers when the user asks to handle PixCode feedback tickets, the feedback platform, a ticket number `ZCT-...`, reading ticket context, downloading a data package, updating ticket progress, resolving a ticket, transferring a ticket, or batch archiving/commenting/rejecting/closing.

## Key Constraints

- Use `PIXCODE_FEEDBACK_BASE_URL` by default, falling back to `https://feedback.example.invalid` when it is not set.
- Management API authentication uses `Authorization: Bearer $PIXCODE_FEEDBACK_ADMIN_JWT`.
- If the token does not exist, go through the device authorization flow; do not forge a token.
- Before a write operation, first read the ticket context and confirm the ticket number, status, and user intent.
- The dangerous operation `delete` may only be executed when the user explicitly requests it.
- After a batch API returns, `skipped` must be checked; do not only look at `affected`.
- Use `Resolved` when development is complete; do not use the old status `Waiting for release`.
- Do not leak the JWT, device code, or sensitive attachment content in the final reply.

## Content Structure

- `SKILL.md`: core flow, authentication prerequisites, safety boundaries, and common command entry points.
- `references/api.md`: the API list, parameters, statuses, and curl examples organized from the Feishu document.

## Verification

After creation, execute the skill validation script:

```bash
python3 /Users/dev/.codex/skills/.system/skill-creator/scripts/quick_validate.py .agents/skills/pixcode-feedback-tickets
```
