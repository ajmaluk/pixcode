# Start storage barrier

main only schedules startup, whereby the adapter calls the CLI located by the existing resolver to execute `storage-migrate`. Database paths and migration SQL are owned by the CLI; this module does not open the database, nor start the app-server, model, MCP, or session.

Keep the executable/runtime prefix parameters (bundle paths containing spaces), remove app-server/agent-server and its running parameters, use parameter arrays for execution, and disable shell splicing. The environment is injected by the startup portal and resolver, and the custom dataBaseDir is retained. Reject when the command does not comply with the original Agent agreement, and do not guess the wrapper behavior.

Success requires zero exit of the child process and returns versioned strict JSON; migration results are returned after shared schema verification. A non-zero exit or parse failure is propagated to main where there is retry/backup/exit interaction. No timeouts to restart or retry queues; SQL runner handles idempotence, locks, and rollbacks itself. The output limit prevents loss of control, and the execution deadline is not set according to the database size.

Timing: app migration → CLI storage-migrate → both successful → scheduler/Host/window. Both libraries do not claim cross-process atomic transactions; retries rely on a per-library ledger, and unknown future ids and checksum rules are still enforced by the common runner.
