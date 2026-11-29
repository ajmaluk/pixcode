// Directly reading the internal queue will cause the open source WDIO configuration to fail to load; the list is generated from the original queue, and the target determination remains consistent.
import remoteTargetSpecs from "./e2e-remote-target-specs.json" with { type: "json" };
import {
  DEDICATED_FIXTURE_SPECS,
  QUEUED_SPECIAL_ENVIRONMENT_SPECS,
} from "./r3-remote-spec-inventory.mjs";

const dedicatedFormalSpecs = [
  ...DEDICATED_FIXTURE_SPECS,
  ...QUEUED_SPECIAL_ENVIRONMENT_SPECS,
  // After being corrected, the default recursive collection will hit special items: Python lacks real resources, and Mach-O rewrite lacks macOS and Chinese spaces HOME.
  // Continue to use file-by-file access, retain the original resources and platform pre-check, and avoid ordinary CI from reporting missing environments as product failures.
  "conversation-session/conversation-session-preinstalled-tools-python-resource.test.ts",
  "conversation-session/conversation-session-preinstalled-tools-rewrite.test.ts",
].map((spec) => spec.replace("/manual-review/pending/", "/"));

export const SSH_FORMAL_SPEC_GLOB =
  "./test/e2e/conversation-session/**/conversation-session-ssh-remote*.test.ts";
// Root cause of the bug: Domain-by-domain enumeration misses new candidate directories, resulting in inconsistency between the full volume of a single process and the formal collection of shards.
export const MANUAL_REVIEW_SPEC_GLOB = "./test/e2e/**/manual-review/**/*.test.ts";

const REQUIRED_SSH_E2E_ENV = [
  "PIXCODE_E2E_SSH_HOST",
  "PIXCODE_E2E_SSH_USERNAME",
  "PIXCODE_E2E_SSH_PASSWORD",
];

export function hasRequiredSshE2EEnvironment(env) {
  return REQUIRED_SSH_E2E_ENV.every((name) => env[name]?.trim());
}

// Reason for fix: The remote queue case is prepared clean targets by harness by case (PIXCODE_E2E_SSH_CONTAINER is its flag).
// Windows CI only incorporates SSH credentials when they are shared, multiple shards upgrade/preempt each other on the same host,
// Shown as "Updating", source-server-upgrade-required and missing containers. If there is no harness, the whole package is excluded.
function hasSshHarnessE2EEnvironment(env) {
  return hasRequiredSshE2EEnvironment(env) && Boolean(env.PIXCODE_E2E_SSH_CONTAINER?.trim());
}

function isRemoteQueueFormalSpec(spec) {
  const normalized = spec.replaceAll("\\", "/");
  return remoteTargetSpecs.some((candidate) => normalized.endsWith(`/test/e2e/${candidate}`));
}

export function isSshFormalSpec(spec) {
  const normalized = spec.replaceAll("\\", "/");
  return (
    /\/conversation-session\/(?:[^/]+\/)*conversation-session-ssh-remote/u.test(normalized) ||
    isRemoteQueueFormalSpec(normalized)
  );
}

/** Default formal collection environment access: queue case requires harness, and ssh-remote that has not yet joined the queue only requires credentials. */
export function isFormalSpecAdmittedByEnvironment(spec, env) {
  // Scenario glob will recursively hit candidates; shards must be excluded before being expanded into explicit files, and directory migration cannot be regarded as positive.
  if (spec.replaceAll("\\", "/").includes("/manual-review/")) return false;
  // Ordinary SSH containers do not mean systemd, real accounts, fault injection or legacy builds; special projects only accept file-by-file directed execution.
  if (
    dedicatedFormalSpecs.some((candidate) =>
      spec.replaceAll("\\", "/").endsWith(`/test/e2e/${candidate}`),
    )
  )
    return false;
  if (isRemoteQueueFormalSpec(spec)) return hasSshHarnessE2EEnvironment(env);
  if (isSshFormalSpec(spec)) return hasRequiredSshE2EEnvironment(env);
  return true;
}

export function resolveEnvironmentGatedFormalSpecExcludes({ env, targeted }) {
  // Reason for repair: SSH P0 relies on the real server. By default, including the full amount without credentials will only cause the environment to be missing.
  // Mistakenly recorded as three product failures; explicitly directed running still retains the helper's missing variable fail-closed prompt.
  if (targeted) return [];
  return [
    ...dedicatedFormalSpecs.map((spec) => `./test/e2e/${spec}`),
    ...(hasRequiredSshE2EEnvironment(env) ? [] : [SSH_FORMAL_SPEC_GLOB]),
    ...(hasSshHarnessE2EEnvironment(env)
      ? []
      : remoteTargetSpecs.map((spec) => `./test/e2e/${spec}`)),
  ];
}

/** Directory glob is a batch regression; only when files are specified one by one will the environment access control be overwritten and an error will be reported based on the missing configuration. */
export function isExplicitE2ESpecSelection(specs) {
  return specs.length > 0 && specs.every((spec) => !/[*?[{]/u.test(spec));
}
