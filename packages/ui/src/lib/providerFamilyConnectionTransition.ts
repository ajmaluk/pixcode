import type { ISettingService } from "@pixcode/services";
import type {
  AppSettings,
  ProviderFamilyDomain,
  ProviderFamilyConnectionSelection,
} from "@pixcode/shared";

/** The settings page is shared with Composer: submit the identity first, and then the existing Provider will publish the executable directory simultaneously. */
export async function persistProviderFamilyConnection<T>({
  family,
  selection,
  read,
  update,
  synchronize,
}: {
  family: ProviderFamilyDomain;
  selection: ProviderFamilyConnectionSelection;
  read: () => Promise<Partial<AppSettings>>;
  update: ISettingService["update"];
  synchronize: (restoring?: boolean) => Promise<T>;
}): Promise<T> {
  const before = { ...(await read()) };
  const updatedAt = Math.max(Date.now(), (before.providerFamilyDomainUpdatedAt ?? 0) + 1);
  // Reason: The complete mapping for cross-window reads expires; commits must be compared within a write lock by the set owner, and conflicts are handed over to the user for retry.
  await update(
    {
      providerFamilyDomain: family,
      providerFamilyDomainUpdatedAt: updatedAt,
      providerFamilyDomainMigrated: true,
      providerFamilyConnectionSelections: {
        ...before.providerFamilyConnectionSelections,
        [family]: selection,
      },
    },
    {
      providerFamilyDomain: before.providerFamilyDomain,
      providerFamilyConnectionSelections: before.providerFamilyConnectionSelections,
      providerFamilyDomainUpdatedAt: before.providerFamilyDomainUpdatedAt ?? 0,
    },
  );
  try {
    return await synchronize();
  } catch (cause) {
    // Reason: When the settings are saved but the synchronization fails, the old model may use the new team identity; after restoring the settings and resynchronizing, you cannot just roll back the check box.
    try {
      const latest = await read();
      // Reason: The connection is saved by brand, but the global brand is shared across windows; only the connection value will roll back the new selection of another brand.
      if (
        latest.providerFamilyDomain === family &&
        latest.providerFamilyDomainUpdatedAt === updatedAt &&
        JSON.stringify(latest.providerFamilyConnectionSelections?.[family]) ===
          JSON.stringify(selection)
      ) {
        // Reason: There may still be concurrent operations between the above ownership check and the write; rollback must also be within the lock CAS.
        await update(
          {
            providerFamilyDomain: before.providerFamilyDomain,
            providerFamilyDomainUpdatedAt: Date.now(),
            providerFamilyConnectionSelections: {
              ...latest.providerFamilyConnectionSelections,
              [family]: before.providerFamilyConnectionSelections?.[family],
            },
          },
          {
            providerFamilyDomain: latest.providerFamilyDomain,
            providerFamilyConnectionSelections: latest.providerFamilyConnectionSelections,
            providerFamilyDomainUpdatedAt: latest.providerFamilyDomainUpdatedAt ?? 0,
          },
        );
        await synchronize(true);
      }
    } catch (rollbackError) {
      // A CAS conflict indicates that other operations were successful; the new settings are preserved, the original synchronization is reported as failed, and the recovery catalog is not republished.
      if (
        rollbackError instanceof Error &&
        rollbackError.message === "Account connection settings changed"
      )
        throw cause;
      throw new AggregateError(
        [cause, rollbackError],
        "Connection synchronization and restoration failed",
      );
    }
    throw cause;
  }
}
