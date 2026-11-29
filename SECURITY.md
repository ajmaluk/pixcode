# Security policy

## Supported versions

Security fixes land on the latest release line. Older pre-release builds are not maintained.

## Reporting a vulnerability

Do not open a public issue. Email **support@uthakkan.in** with the subject prefix
`[security] PixCode` and include:

- the affected version and platform,
- a description of the issue and its impact,
- reproduction steps or a proof of concept,
- any logs, with secrets and personal data removed.

You should receive an acknowledgement within 3 business days. Please give us a reasonable window
to ship a fix before public disclosure; we will credit reporters who want to be named.

## Scope notes

- PixCode is bring-your-own-key: model credentials belong to the user and are stored by the local
  app, not by us. Reports about a provider's own service go to that provider.
- The desktop app executes shell commands and edits files by design; "the agent can run commands"
  is not a vulnerability. Reports about escaping the permission model, privilege escalation,
  cross-workspace data leakage, or remote-control authentication are in scope.
- The marketing site is static; report issues in `site/` for content injection or header
  regressions.
