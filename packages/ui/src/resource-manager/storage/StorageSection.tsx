/**
 * Explorer "Storage" tab.
 * The data comes from useStorageUsage (the projection of the main process StorageService through the preload bridge); this component only holds the UI selection state:
 * The selected disk, open category details, and cleaning targets to be confirmed.
 */
import { LoaderCircle, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import {
  groupStorageRootsByVolume,
  type StorageCategoryId,
  type StorageCleanRequest,
  type StorageCleanResult,
  type StorageManagementBridge,
} from "@pixcode/shared";
import {
  TID_RESOURCE_MANAGER_STORAGE_CLEAN_ALL,
  TID_RESOURCE_MANAGER_STORAGE_RESCAN,
  TID_RESOURCE_MANAGER_STORAGE_SECTION,
  TID_RESOURCE_MANAGER_STORAGE_STATUS,
  TID_RESOURCE_MANAGER_STORAGE_TOTAL,
} from "@pixcode/shared/test-ids";
import { Button } from "@/components/ui/button.js";
import { toast } from "@/components/ui/toast.js";
import { useStorageUsage } from "./useStorageUsage.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { formatBytes } from "@/resource-manager/resourceUsageView.js";
import { formatDateTime } from "@/settings/automationFormat.js";
import { StorageCategoryDetail } from "./StorageCategoryDetail.js";
import { StorageCategoryList } from "./StorageCategoryList.js";
import {
  StorageCleanConfirmDialog,
  type StorageCleanConfirmTarget,
} from "./StorageCleanConfirmDialog.js";
import { StorageDiskCard } from "./StorageDiskCard.js";
import { buildStorageLegend, sumCategoriesAcrossRoots } from "./storageCategoryPresentation.js";

export function StorageSection({
  bridge,
  active,
}: {
  /** window.resourceManager.storage exposed by preload; the default indicates that the bridge is unavailable */
  bridge: StorageManagementBridge | undefined;
  /** Whether the tab is active: scan when activated, cancel when removed */
  active: boolean;
}) {
  const { intl } = usePixCodeIntl();
  const { snapshot, scanning, rescan, cleanMany } = useStorageUsage({ bridge, enabled: active });
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [detailCategory, setDetailCategory] = useState<StorageCategoryId | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<StorageCleanConfirmTarget | null>(null);
  const [cleaningCategories, setCleaningCategories] =
    useState<ReadonlySet<StorageCategoryId> | null>(null);

  const groups = useMemo(() => groupStorageRootsByVolume(snapshot?.roots ?? []), [snapshot]);
  // The selected volume is derived during the rendering period: when the key clicked by the user becomes invalid (the volume changes after rescanning), it will automatically fall back to the first card without using an effect to write back the state.
  const selectedGroup = groups.find((group) => group.key === selectedGroupKey) ?? groups[0] ?? null;
  const categories = useMemo(
    () => (selectedGroup ? sumCategoriesAcrossRoots(selectedGroup.roots) : []),
    [selectedGroup],
  );
  const totalBytes = (snapshot?.roots ?? []).reduce((sum, root) => sum + root.bytes, 0);
  const status = scanning ? "scanning" : (snapshot?.status ?? "idle");
  const cleanableCategories = useMemo(
    () => categories.filter((category) => category.cleanability !== "none" && category.bytes > 0),
    [categories],
  );
  const cleanableBytes = cleanableCategories.reduce((sum, category) => sum + category.bytes, 0);
  const cleaningCategory =
    cleaningCategories?.size === 1 ? ([...cleaningCategories][0] ?? null) : null;
  const busy = cleaningCategories !== null;

  const runCleanCategories = useCallback(
    async (categoryIds: readonly StorageCategoryId[]) => {
      if (!selectedGroup || categoryIds.length === 0) return;
      setCleaningCategories(new Set(categoryIds));
      setConfirmTarget(null);
      try {
        // There may be two roots (home and custom data path) on the same volume. Batch all root/category
        // requests so the hook starts only one rescan after the batch instead of one per category.
        const requests: StorageCleanRequest[] = [];
        for (const root of selectedGroup.roots) {
          for (const categoryId of categoryIds) {
            requests.push({ rootId: root.id, categoryId });
          }
        }
        const results = await cleanMany(requests);
        const merged: StorageCleanResult = results.reduce(
          (total, result) => ({
            freedBytes: total.freedBytes + result.freedBytes,
            deletedCount: total.deletedCount + result.deletedCount,
            skippedCount: total.skippedCount + result.skippedCount,
            failures: [...total.failures, ...result.failures],
          }),
          { freedBytes: 0, deletedCount: 0, skippedCount: 0, failures: [] },
        );
        if (merged.deletedCount === 0 && merged.failures.length === 0) {
          toast(intl.formatMessage({ id: "resourceManager.storage.cleanNothing" }));
        } else if (merged.failures.length > 0) {
          toast(
            intl.formatMessage(
              { id: "resourceManager.storage.cleanPartial" },
              { size: formatBytes(merged.freedBytes), count: merged.failures.length },
            ),
          );
        } else {
          toast(
            intl.formatMessage(
              { id: "resourceManager.storage.cleanSuccess" },
              { size: formatBytes(merged.freedBytes) },
            ),
          );
        }
      } catch (error) {
        logger.error("[storage] clean failed", { categoryIds, error });
        toast(intl.formatMessage({ id: "resourceManager.storage.cleanFailed" }));
      } finally {
        setCleaningCategories(null);
        setConfirmTarget(null);
      }
    },
    [cleanMany, intl, selectedGroup],
  );

  const requestClean = useCallback(
    (categoryId: StorageCategoryId) => {
      const category = categories.find((item) => item.id === categoryId);
      if (!category || category.cleanability === "none") return;
      if (category.cleanability === "confirm") {
        setConfirmTarget({ categoryIds: [categoryId], bytes: category.bytes });
        return;
      }
      void runCleanCategories([categoryId]);
    },
    [categories, runCleanCategories],
  );

  const requestCleanAll = useCallback(() => {
    if (cleanableCategories.length === 0) {
      toast(intl.formatMessage({ id: "resourceManager.storage.cleanNothing" }));
      return;
    }
    setConfirmTarget({
      categoryIds: cleanableCategories.map((category) => category.id),
      bytes: cleanableBytes,
    });
  }, [cleanableBytes, cleanableCategories, intl]);

  if (!bridge) {
    return (
      <div
        data-testid={TID_RESOURCE_MANAGER_STORAGE_SECTION}
        className="rounded-xl border border-destructive/30 bg-card px-4 py-3 text-ui-sm text-destructive"
      >
        {intl.formatMessage({ id: "resourceManager.unavailable" })}
      </div>
    );
  }

  return (
    <div data-testid={TID_RESOURCE_MANAGER_STORAGE_SECTION} className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="text-ui-caption text-foreground-subtle">
            {intl.formatMessage({ id: "resourceManager.storage.summaryTotal" })}
          </div>
          <div
            data-testid={TID_RESOURCE_MANAGER_STORAGE_TOTAL}
            className="text-ui-xl font-semibold tabular-nums text-foreground"
          >
            {formatBytes(totalBytes)}
          </div>
        </div>
        <div
          data-testid={TID_RESOURCE_MANAGER_STORAGE_STATUS}
          data-state={status}
          className="flex items-center gap-1.5 text-ui-caption text-foreground-subtle"
        >
          {scanning ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : null}
          {scanning
            ? intl.formatMessage({ id: "resourceManager.storage.scanning" })
            : snapshot?.finishedAt
              ? intl.formatMessage(
                  { id: "resourceManager.storage.lastScanned" },
                  {
                    time: formatDateTime(snapshot.finishedAt),
                  },
                )
              : snapshot?.status === "failed"
                ? intl.formatMessage({ id: "resourceManager.storage.failed" })
                : intl.formatMessage({ id: "resourceManager.storage.idle" })}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid={TID_RESOURCE_MANAGER_STORAGE_CLEAN_ALL}
            disabled={scanning || busy || cleanableCategories.length === 0}
            onClick={requestCleanAll}
          >
            {busy && cleaningCategories && cleaningCategories.size > 1 ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
            {intl.formatMessage({ id: "resourceManager.storage.cleanAll" })}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid={TID_RESOURCE_MANAGER_STORAGE_RESCAN}
            disabled={scanning || busy}
            onClick={() => void rescan()}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            {intl.formatMessage({ id: "resourceManager.storage.rescan" })}
          </Button>
        </div>
      </div>

      {snapshot && snapshot.errors.length > 0 ? (
        <div className="text-ui-caption text-warning">
          {intl.formatMessage(
            { id: "resourceManager.storage.errors" },
            { count: snapshot.errors.length },
          )}
        </div>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="space-y-3">
          {groups.map((group, index) => (
            <StorageDiskCard
              key={group.key}
              group={group}
              index={index}
              legend={buildStorageLegend(sumCategoriesAcrossRoots(group.roots))}
              selected={group.key === selectedGroup?.key}
              selectable={groups.length > 1}
              onSelect={() => {
                setSelectedGroupKey(group.key);
                setDetailCategory(null);
              }}
            />
          ))}
          {/* The estimate description follows the disk card right next to the number it explains, rather than sinking to the bottom of the page */}
          <div className="px-1 text-ui-caption text-foreground-subtlest">
            {intl.formatMessage({ id: "resourceManager.storage.estimate" })}
          </div>
        </div>
        <div className="min-w-0">
          {selectedGroup && detailCategory ? (
            <StorageCategoryDetail
              categoryId={detailCategory}
              roots={selectedGroup.roots}
              cleaning={cleaningCategory === detailCategory}
              disabled={busy || scanning}
              onBack={() => setDetailCategory(null)}
              onClean={() => requestClean(detailCategory)}
              onReveal={(absolutePath) => bridge?.revealPath(absolutePath) ?? Promise.resolve()}
            />
          ) : (
            <StorageCategoryList
              categories={categories}
              cleaningCategory={cleaningCategory}
              disabled={busy || scanning}
              onOpen={setDetailCategory}
              onClean={requestClean}
            />
          )}
        </div>
      </div>

      <StorageCleanConfirmDialog
        target={confirmTarget}
        pending={busy}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => {
          if (confirmTarget) void runCleanCategories(confirmTarget.categoryIds);
        }}
      />
    </div>
  );
}
