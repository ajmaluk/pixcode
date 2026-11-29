# Resource manager

Host's `processResourceSampler` reads the local process table and divides basic services, task processes and plug-ins according to the latest known ancestors.
Main merges Electron indicators and Host reports, and the UI displays the same snapshot through the injected query/start/stop interface.

- The Agent root belongs to the base service and non-plugin descendants belong to the task process; the MCP root and its descendants are known to maintain plug-in classification.
- Classification only affects grouping; the PixCode total includes all processes, and each PID is counted only once.
- The UI does not start the Agent, does not query the OS process table, and does not infer ownership based on the command name or task/session.
- Sampling start/stop, cancellation, and late results are still handled by the existing Main/Host link.
- Resource Manager is only available on Desktop and does not change the delivery of business messages to remote or mobile phones.

For complete specifications and acceptance, see [Resource Manager spec](../../../../docs/electron/resource-manager.md).
