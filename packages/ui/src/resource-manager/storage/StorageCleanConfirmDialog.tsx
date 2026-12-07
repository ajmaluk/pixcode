import { LoaderCircle } from "lucide-react";
import { type StorageCategoryId } from "@pixcode/shared";
import {
  TID_RESOURCE_MANAGER_STORAGE_CONFIRM_ACCEPT,
  TID_RESOURCE_MANAGER_STORAGE_CONFIRM_CANCEL,
  TID_RESOURCE_MANAGER_STORAGE_CONFIRM_DIALOG,
} from "@pixcode/shared/test-ids";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { formatBytes } from "@/resource-manager/resourceUsageView.js";
import { storageCategoryTitleId } from "./storageCategoryPresentation.js";

export interface StorageCleanConfirmTarget {
  categoryIds: StorageCategoryId[];
  bytes: number;
}

export function StorageCleanConfirmDialog({
  target,
  pending,
  onCancel,
  onConfirm,
}: {
  target: StorageCleanConfirmTarget | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { intl } = usePixCodeIntl();
  const singleCategoryId =
    target?.categoryIds.length === 1 ? (target.categoryIds[0] ?? null) : null;
  return (
    <AlertDialog
      open={target !== null}
      onOpenChange={(open) => (!open && !pending ? onCancel() : undefined)}
    >
      <AlertDialogContent data-testid={TID_RESOURCE_MANAGER_STORAGE_CONFIRM_DIALOG}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {target
              ? singleCategoryId
                ? intl.formatMessage(
                    { id: "resourceManager.storage.confirmTitle" },
                    {
                      category: intl.formatMessage({
                        id: storageCategoryTitleId(singleCategoryId),
                      }),
                    },
                  )
                : intl.formatMessage({ id: "resourceManager.storage.confirmAllTitle" })
              : null}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {target
              ? `${
                  singleCategoryId
                    ? intl.formatMessage({
                        id: `resourceManager.storage.confirmDescription.${singleCategoryId}`,
                      })
                    : intl.formatMessage({ id: "resourceManager.storage.confirmAllDescription" })
                } ${intl.formatMessage(
                  { id: "resourceManager.storage.confirmSize" },
                  { size: formatBytes(target.bytes) },
                )}`
              : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            data-testid={TID_RESOURCE_MANAGER_STORAGE_CONFIRM_CANCEL}
            disabled={pending}
          >
            {intl.formatMessage({ id: "common.cancel" })}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            data-testid={TID_RESOURCE_MANAGER_STORAGE_CONFIRM_ACCEPT}
            disabled={pending}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}
            {intl.formatMessage({ id: "resourceManager.storage.clean" })}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
