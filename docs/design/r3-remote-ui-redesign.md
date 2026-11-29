# Remote UI design entry point

The legacy device grouping, five-step wizard, four-state colors, and manual model-sync design have been retired. The current contracts are maintained by the following documents:

- [Connection UX](../architecture/remote-device-connection-ux-spec.md): the three-screen wizard, unified five states, errors, device cards, logs, and accessibility.
- [Project navigation](../remote/project-first-remote-navigation-spec.md): flat projects, details, in-place reconnection, and navigation recovery.
- [Design specification](../../DESIGN.md): semantic tokens, font sizes, dimensions, themes, and accessibility.
- [Provider Provisioning](../remote/provider-provisioning.md): local editing and automatic distribution, with no remote model editing or manual sync entry point.

The remote no-project chat UI has been disabled; historical data is retained. Project online icons and the disconnected state use neutral presentation, and "needs attention" uses a warning; the complete priority order is maintained only in the UX five-state table.

The prototype was not committed to the repository and cannot serve as replayable verification evidence. For the historical §20, RUI-SIMPLE numbering, reviews, and legacy open questions, see the fixed snapshot:

```bash
git show a17a875588b8d66c2bee49236292e174df651363:docs/design/r3-remote-ui-redesign.md
```

All still-undecided items are in the [R3 issue ledger](../architecture/r3-source-server-remote-open-issues.md), and live-run and pending status are in the [coverage matrix](../testing/conversation-session-e2e-coverage-matrix.md).
