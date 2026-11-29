// Shared list and analysis of R3 remote e2e server full queue (harness/remote/run-all-remote.sh):
// Dedicated fixture exceptions for run-queue.mjs to report blocking, queue target type for specs requiring SSH for formal regression filtering.

/**
 * Exceptions that belong to a remote spec, but whose fixture cannot be constructed in the existing stalls of the full queue (relative to test/e2e).
 * run-queue.mjs reports these specs as blocking and keeps them in the plan denominator, without requiring them to be queued into run-all-remote.sh;
 * Each item must indicate what is missing from the queue. After the harness is filled, it will be removed from here and added to the queue.
 */
// Root cause: The queue has already created a clean user for each case, but the old exception is still appended with the same name result, covering the real installation progress result.
// The three-screen wizard specifies home as the first directory from the queue and no longer relies on manual fixtures.
export const DEDICATED_FIXTURE_SPECS = [
  // The queue is missing E-SVC target: requires a privileged container with systemd as PID 1 and a resident user manager.
  // Run locally: R3_DAEMON_SERVICE_CASE=<subscenario> node harness/remote/run-local-docker.mjs --systemd <spec>.
  "conversation-session/remote/installation/conversation-session-r3-daemon-service-fallback.test.ts",
  // Also required is the E-SVC target: delete and reinstall the server root (A4) when the daemon is running as an OS user service.
  // Run locally: node harness/remote/run-local-docker.mjs --systemd <spec>.
  "conversation-session/remote/installation/conversation-session-remote-server-root-replaced-ssh.test.ts",
  // Also required is an E-SVC target: a second user service in the same container with a separate PID namespace to simulate another host sharing the home.
  // Run locally: node harness/remote/run-local-docker.mjs --systemd <spec>.
  "conversation-session/remote/execution/conversation-session-remote-shared-root-peer-host-ssh.test.ts",
  // You need to prepare separate SSH targets for two-factor authentication, Windows shell, garbled shell, and riscv64.
  "conversation-session/remote/installation/conversation-session-ssh-unsupported-target-errors.test.ts",
  // Requires a real v3.16.3 Desktop/Server/Agent build and an old version archive. Ordinary clean containers are not enough to run.
  "conversation-session/runtime/conversation-session-release-3163-upgrade.test.ts",
];

/** Scenarios that have joined the team but need to provide accounts, build environments, or fault injection case by case cannot enter ordinary SSH batch operations. */
export const QUEUED_SPECIAL_ENVIRONMENT_SPECS = [
  "conversation-session/remote/configuration/conversation-session-r3-live-zapi.test.ts",
  "conversation-session/remote/configuration/conversation-session-r3-live-account-provider-team.test.ts",
  "conversation-session/remote/installation/conversation-session-r3-install-environment.test.ts",
];

/**
 * Extracts the enqueued spec from the server queue script text. Queue uses `$PENDING/<name>`, `$FORMAL/<name>`
 * The three writing methods of complete `test/e2e/...` are all normalized here to the path relative to test/e2e.
 */
function extractQueuedSpecs(queueSource) {
  const queued = new Set();
  for (const match of queueSource.matchAll(/\$PENDING\/([\w.-]+\.test\.ts)/gu)) {
    queued.add(`conversation-session/manual-review/pending/${match[1]}`);
  }
  for (const match of queueSource.matchAll(/\$FORMAL\/([\w.-]+\.test\.ts)/gu)) {
    queued.add(`conversation-session/${match[1]}`);
  }
  for (const match of queueSource.matchAll(/test\/e2e\/([\w./-]+\.test\.ts)/gu)) {
    queued.add(match[1]);
  }
  return [...queued].sort();
}

/** The default target type of the officially returned environmental access control multiplexing queue; the none gear does not require SSH. */
export function extractRemoteTargetSpecs(queueSource) {
  return [
    ...new Set(
      queueSource
        .split("\n")
        .filter((line) => /^\s*run_(?:case|git_case|dual_case|docker_case|env_case)\s/u.test(line))
        .flatMap((line) => extractQueuedSpecs(line))
        .map((spec) => spec.replace("/manual-review/pending/", "/")),
    ),
  ].sort();
}
