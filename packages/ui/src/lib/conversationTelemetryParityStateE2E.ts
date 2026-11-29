import {
  buildSessionQuotaBannerDismissKey,
  buildSessionQuotaBannerState,
} from "@/v4/sessionQuotaBannerState.js";

export function runQuotaParityStateAssertions(): string[] {
  const assertions: string[] = [];
  const providerId = "custom-provider";
  const exhausted = buildSessionQuotaBannerState({
    activeProviderId: providerId,
    snapshot: null,
    modelId: "custom-model",
    serverQuotaExhausted: true,
  });
  assertState(
    !exhausted.visible && exhausted.kind === null,
    "quota:hidden-custom-provider",
    assertions,
  );

  const concurrent = buildSessionQuotaBannerState({
    activeProviderId: providerId,
    snapshot: null,
    modelId: "custom-model",
    serverConcurrentLimited: true,
    serverConcurrentLimitBusinessCode: "3010",
    serverConcurrentLimitReason: "retry-exhausted-busy",
  });
  assertState(
    !concurrent.visible && concurrent.kind === null && !concurrent.blocksSubmit,
    "quota:concurrent-hidden-custom-provider",
    assertions,
  );

  const providerLimited = buildSessionQuotaBannerState({
    activeProviderId: providerId,
    snapshot: null,
    modelId: "custom-model",
    serverProviderLimitedBusinessCode: "1308",
    serverProviderLimitedMessage: "[1308][quota][request-id]",
  });
  assertState(
    !providerLimited.visible && providerLimited.providerLimitedMessage === null,
    "quota:provider-limited-hidden-custom-provider",
    assertions,
  );
  assertState(
    buildSessionQuotaBannerDismissKey(concurrent, "error-a") === null &&
      buildSessionQuotaBannerDismissKey(concurrent, "error-b") === null,
    "quota:dismiss-key-hidden",
    assertions,
  );
  return assertions;
}

function assertState(condition: boolean, label: string, assertions: string[]): void {
  if (!condition) {
    throw new Error(`conversation telemetry parity state assertion failed: ${label}`);
  }
  assertions.push(label);
}

export { runRequestVerificationParityAssertions } from "@/request-security-edition/parity.js";
