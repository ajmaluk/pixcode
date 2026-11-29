import { resolveSeededReplayBaseUrl } from "./custom-openai-provider-store.js";

/** Release fixture after key UI action/runtime assertion completes; does not modify production clocks or production responses. */
export async function releaseControlledReplay(fixtureId: string): Promise<void> {
  const baseUrl = await waitForControlledReplay(fixtureId);
  const result = await fetch(`${baseUrl}/__e2e__/release/${encodeURIComponent(fixtureId)}`, {
    method: "POST",
    signal: AbortSignal.timeout(5000),
  });
  if (result.status !== 204)
    throw new Error(`Failed to release fixture: ${fixtureId} (${result.status})`);
}

/** Wait for the target to actually enter the level; accepting the receipt does not guarantee that initialization and execution have started. */
export async function waitForControlledReplay(fixtureId: string): Promise<string> {
  const baseUrl = await resolveSeededReplayBaseUrl();
  if (!baseUrl) throw new Error("Controlled replay is missing the service URL for this run");
  await browser.waitUntil(
    async () => {
      const response = await fetch(`${baseUrl}/__e2e__/gates`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error(`Failed to read the controlled stream: ${response.status}`);
      const ids = (await response.json()) as string[];
      return ids.includes(fixtureId);
    },
    {
      timeout: 15_000,
      interval: 100,
      timeoutMsg: `fixture did not enter the waiting-for-release state: ${fixtureId}`,
    },
  );
  return baseUrl;
}
