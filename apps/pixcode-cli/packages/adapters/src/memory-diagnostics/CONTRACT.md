# CLI memory diagnostics and crash evidence

StartCliMemoryDiagnostics is called when app-server is ready, and stop is called when exiting.
This module has exclusive access to the inspector and diagnostic files; it only reads caller-supplied counters and does not hold sessions or context.
No source maps, script sources, debug ports, forced GC or full heap snapshots.

Sampling and loading are done in transit at a time, and samples are lost when busy. There are upper limits on the allocation window, number of nodes, projection stack, and file size.
Only one file budget is maintained across processes through existing directory locks; lock competition is not queued, and failures are not propagated to tasks.
The feedback archive is re-safely projected according to the shared sanitizeCliMemoryDiagnostic contract.
The time taken for synchronization work is measured at the adapter operation boundary, and the business scheduling time before asynchronous recovery is not included in the budget.
The reason, time, and elapsed time for the first downgrade are retained with bounded records; the old format is compatible and does not add exit sampling or disk flushing barriers.

Host stderr evidence and feedback archives are jointly maintained by this module: `createAgentStderrTail` only retains desensitized bounded text,
The continuous stack cannot crowd out fatal headers; the stream listening and drain contracts of `AgentStderrCollector` remain unchanged.
Does not take over ProcessManager exit, restart, process tree cleanup, or task status.

Full parameters and acceptance are available in docs/monitoring/memory-diagnostics-log.md.
