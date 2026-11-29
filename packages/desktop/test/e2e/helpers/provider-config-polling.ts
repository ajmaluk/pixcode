const PROVIDER_CONFIG_POLLING_SETTLE_MS = 2_000;

/**
 * Personal Provider Config is read by running Agents on a polling cycle.
 * E2E uniformly sets aside two seconds after the final save to avoid continuing to rely on deleted Registry push logs.
 */
export async function waitForProviderConfigPolling(): Promise<void> {
  await browser.pause(PROVIDER_CONFIG_POLLING_SETTLE_MS);
}
