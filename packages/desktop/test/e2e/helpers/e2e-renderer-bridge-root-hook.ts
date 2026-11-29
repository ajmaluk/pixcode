export interface E2ERendererBridgeRootHooks {
  beforeAll: () => Promise<void>;
}

export function createE2ERendererBridgeRootHooks(
  runPreflight: () => Promise<void>,
  readBeforeSessionError: () => unknown = () => null,
): E2ERendererBridgeRootHooks {
  return {
    // Bug root cause: WDIO config hooks will record ordinary exceptions and then resolve, unable to prevent bad sessions from continuing to run cases.
    // Use Mocha's native root hook to make preflight rejection a true root-hook failure.
    async beforeAll() {
      const beforeSessionError = readBeforeSessionError();
      if (beforeSessionError !== null) {
        throw new Error(
          `e2e-before-session infra failure: ${formatErrorMessage(beforeSessionError)}`,
          beforeSessionError instanceof Error ? { cause: beforeSessionError } : undefined,
        );
      }
      await runPreflight();
    },
  };
}

function formatErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
