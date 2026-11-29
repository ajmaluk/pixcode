import type { ISettingService } from "@pixcode/services";
import {
  type AppSettings,
  type ProviderFamilyConnectionSelectionSettings,
  type ProviderFamilyDomain,
} from "@pixcode/shared";

export function resolveLogoutProviderFamilyDomain(params: {
  currentDomain: ProviderFamilyDomain | null | undefined;
}): ProviderFamilyDomain | null {
  void params;
  return null;
}

export async function setProviderFamilyDomain(
  settingService: Pick<ISettingService, "get" | "update">,
  domain: ProviderFamilyDomain,
): Promise<void> {
  const currentSettings = await settingService.get();
  await settingService.update(
    {
      providerFamilyDomain: domain,
      providerFamilyDomainUpdatedAt: Date.now(),
      providerFamilyDomainMigrated: true,
      // WelcomeScreen OAuth login indicates that the user has selected the Coding Plan/OAuth mode of the same family.
      // Write-only providerFamilyDomain will retain the apiKey mode written in the previous API Key entry, causing it to still stop at API Key after successful login.
      providerFamilyConnectionSelections: buildOAuthProviderFamilySelections(
        domain,
        currentSettings.providerFamilyConnectionSelections,
      ),
    },
    {
      // Reason: The login entry also writes complete mapping and must share CAS access with Composer.
      providerFamilyDomain: currentSettings.providerFamilyDomain,
      providerFamilyConnectionSelections: currentSettings.providerFamilyConnectionSelections,
      providerFamilyDomainUpdatedAt: currentSettings.providerFamilyDomainUpdatedAt ?? 0,
    },
  );
}

export function buildOAuthProviderFamilySelections(
  domain: ProviderFamilyDomain,
  currentSelections: ProviderFamilyConnectionSelectionSettings | null | undefined,
): ProviderFamilyConnectionSelectionSettings {
  return {
    ...currentSelections,
    [domain]: { kind: "individual-coding-plan" },
  };
}

export async function clearProviderFamilyDomain(
  settingService: Pick<ISettingService, "update">,
): Promise<void> {
  await settingService.update({
    // Reason for cleaning: providerFamilyDomain passes undefined through RPC and is easily swallowed.
    // settingService will convert the empty string to undefined to ensure that it will not continue to filter to the old domain after exiting/unbinding.
    providerFamilyDomain: "" as AppSettings["providerFamilyDomain"],
    providerFamilyDomainUpdatedAt: Date.now(),
    providerFamilyDomainMigrated: true,
  });
}
