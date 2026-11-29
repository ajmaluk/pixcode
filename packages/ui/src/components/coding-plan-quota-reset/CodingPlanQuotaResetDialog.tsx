import type { UIEvent } from "react";
import { useEffect, useRef, useState } from "react";
import type { CodingPlanResetType } from "@pixcode/shared";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { getContextQuotaMeterGridClass } from "@/chat-input-toolbar/contextQuotaMeterGrid.js";
import { burstCodingPlanQuotaResetConfetti } from "@/lib/codingPlanQuotaResetConfetti.js";

const SUCCESS_DISPLAY_MS = 600;
// The "Reset" position of the confirmation page is similar to the "Reset" position of the list row, and the connecting dots will penetrate; the confirmation click will be ignored during the period after switching to the confirmation page.
const CONFIRM_ARM_DELAY_MS = 500;
const ROW_EXIT_MS = 820;

export interface CodingPlanQuotaResetDialogUsageItem {
  color: string;
  id: string;
  label: string;
  percentage: number | null;
  resetTime?: string;
  value: string;
}

export interface CodingPlanQuotaResetDialogResetItem {
  count: number;
  expiresAt: number | null;
  onReset: () => Promise<void>;
  processing?: boolean;
  resetType: CodingPlanResetType;
}

export interface CodingPlanQuotaResetDialogConfig {
  resetItems: CodingPlanQuotaResetDialogResetItem[];
  usageItems: CodingPlanQuotaResetDialogUsageItem[];
}

function getRemainingSeconds(expiresAt: number, now: number): number {
  return Math.max(0, Math.ceil((expiresAt - now) / 1_000));
}

/**
 * Whether the bank still holds write-off opportunities; the same caliber as hasUsableCodingPlanQuotaResetOpportunity,
 * Just don't exclude processing - the rows in write-off should be retained for display loading.
 */
function isResetItemUsable(item: CodingPlanQuotaResetDialogResetItem, now: number): boolean {
  return item.count > 0 && item.expiresAt !== null && item.expiresAt > now;
}

export function formatCodingPlanQuotaResetCountdown(
  totalSeconds: number,
  formatMessage: (descriptor: { id: string }, values?: Record<string, string>) => string,
): string {
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const values = {
    days: String(days),
    hours: String(hours),
    minutes: String(minutes),
    seconds: String(seconds),
  };
  if (days > 0) {
    return hours > 0
      ? formatMessage({ id: "codingPlan.quotaReset.countdown.daysHours" }, values)
      : formatMessage({ id: "codingPlan.quotaReset.countdown.daysOnly" }, values);
  }
  if (hours > 0) {
    return minutes > 0
      ? formatMessage({ id: "codingPlan.quotaReset.countdown.hoursMinutes" }, values)
      : formatMessage({ id: "codingPlan.quotaReset.countdown.hoursOnly" }, values);
  }
  return formatMessage({ id: "codingPlan.quotaReset.countdown.minutesSeconds" }, values);
}

function readScrollMasks(viewport: HTMLDivElement) {
  return {
    bottom: viewport.scrollTop + viewport.clientHeight < viewport.scrollHeight - 1,
    top: viewport.scrollTop > 1,
  };
}

function resetTypeLabelId(resetType: CodingPlanResetType) {
  return resetType === "WEEK"
    ? "codingPlan.quotaReset.dialog.week"
    : "codingPlan.quotaReset.dialog.fiveHour";
}

function resetTypeAriaId(resetType: CodingPlanResetType) {
  return resetType === "WEEK"
    ? "codingPlan.quotaReset.resetAriaWeek"
    : "codingPlan.quotaReset.resetAria";
}

function confirmTitleId(resetType: CodingPlanResetType) {
  return resetType === "WEEK"
    ? "codingPlan.quotaReset.confirmTitleWeek"
    : "codingPlan.quotaReset.confirmTitle";
}

// The pop-up usage card ID is unified from the three entries to fiveHour/weekly, and the confirmation page uses this to compare the current remaining balance.
function usageItemIdForResetType(resetType: CodingPlanResetType) {
  return resetType === "WEEK" ? "weekly" : "fiveHour";
}

function confirmTypeAriaId(resetType: CodingPlanResetType) {
  return resetType === "WEEK"
    ? "codingPlan.quotaReset.confirmAriaWeek"
    : "codingPlan.quotaReset.confirmAria";
}

export function CodingPlanQuotaResetDialog({
  config,
  open,
  onOpenChange,
}: {
  config: CodingPlanQuotaResetDialogConfig;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { intl, locale } = usePixCodeIntl();
  const [now, setNow] = useState(() => Date.now());
  // Bugfix: Write-off cannot be withdrawn. If you once clicked "Reset" and directly /used, the user mistakenly encountered the opportunity to waste in vain (especially the weekly reset card).
  // Now click "Reset" to go to the confirmation page, which shows which opportunity will be used and the amount change, and then click "Reset" to write it off;
  // Return, Esc or closing the pop-up box are not consumed.
  const [confirmingType, setConfirmingType] = useState<CodingPlanResetType | null>(null);
  const [resettingType, setResettingType] = useState<CodingPlanResetType | null>(null);
  const [successfulType, setSuccessfulType] = useState<CodingPlanResetType | null>(null);
  const [exitingType, setExitingType] = useState<CodingPlanResetType | null>(null);
  const [scrollMasks, setScrollMasks] = useState({ bottom: false, top: false });
  const resetListRef = useRef<HTMLDivElement>(null);
  const confirmArmedAtRef = useRef(0);
  // The confirmation page replaces the list, and successful scattering must be issued from the "Reset" button in the corresponding row.
  const rowResetButtonRefs = useRef<Partial<Record<CodingPlanResetType, HTMLButtonElement | null>>>(
    {},
  );
  const timersRef = useRef<number[]>([]);
  const wasOpenRef = useRef(false);
  // At the end of the successful feedback, the latest config should be used to decide whether to leave or leave the row. The item in the delayed task is the old snapshot when clicked.
  const resetItemsRef = useRef(config.resetItems);

  useEffect(() => {
    resetItemsRef.current = config.resetItems;
  }, [config.resetItems]);

  useEffect(() => {
    if (open !== wasOpenRef.current) {
      // Use a delayed task to close the row for successful feedback; if the user closes and reopens it midway, the old task will contaminate the new pop-up state.
      for (const timer of timersRef.current) window.clearTimeout(timer);
      timersRef.current = [];
    }
    if (open && !wasOpenRef.current) {
      setConfirmingType(null);
      setResettingType(null);
      setSuccessfulType(null);
      setExitingType(null);
    }
    wasOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [open]);

  useEffect(
    () => () => {
      for (const timer of timersRef.current) window.clearTimeout(timer);
    },
    [],
  );

  // Bugfix: The pop-up box once recorded a separate "Number of canceled tickets" locally, which formed two data sources with the entry's opportunity balance.
  // In the completion state, the balance is reset to zero, and after one line is written off, the remaining lines are expired in space, which is rendered as "Expires in 0 minutes and 0 seconds".
  // The new status will be corrected only after reopening the pop-up box. Now completed, truthfully carry the remaining opportunities, number of tickets/expiry/can they be displayed
  // Read-only config; rows in animation (click → success → collapse) are temporarily retained.
  const visibleResetItems = config.resetItems.filter(
    (item) =>
      isResetItemUsable(item, now) ||
      resettingType === item.resetType ||
      successfulType === item.resetType ||
      exitingType === item.resetType,
  );

  useEffect(() => {
    const viewport = resetListRef.current;
    if (viewport) setScrollMasks(readScrollMasks(viewport));
  }, [visibleResetItems.length]);

  const updateScrollMasks = (event: UIEvent<HTMLDivElement>) => {
    const next = readScrollMasks(event.currentTarget);
    setScrollMasks((current) =>
      current.top === next.top && current.bottom === next.bottom ? current : next,
    );
  };

  // When the opportunity expires during the confirmation period, is used up by other portals, or is processed by other portals, the confirmation page will automatically return to the list.
  // The in-progress status is displayed by the list row; otherwise the confirmation button can be clicked but is silently ignored by resetLimit. Your own confirmation on this page will be cleared first
  // Confirm the type before entering processing, which will not be affected by this judgment.
  const confirmingItem =
    confirmingType === null
      ? null
      : (visibleResetItems.find(
          (item) =>
            item.resetType === confirmingType && !item.processing && isResetItemUsable(item, now),
        ) ?? null);
  // Bugfix: When the target fails, only confirmingItem is derived as null and confirmingType remains. Similar opportunities will appear again later.
  // (The pop-up box is kept mounted by another type of opportunity) It will automatically jump back to the old confirmation page, and the old entry time will be used, and it will be canceled at one point.
  // If it fails, clear the confirmation type and return to the list; you can only click "Reset" in the row to enter the confirmation page, and the entry time will be recorded again.
  // Use the render-time adjustment state instead of the effect to avoid submitting a frame of "type residual" intermediate state first.
  if (confirmingType !== null && confirmingItem === null) {
    setConfirmingType(null);
  }
  const confirmingUsage = confirmingItem
    ? config.usageItems.find(
        (usage) => usage.id === usageItemIdForResetType(confirmingItem.resetType),
      )
    : undefined;

  const resetLimit = async (item: CodingPlanQuotaResetDialogResetItem) => {
    if (resettingType !== null || item.processing) return;
    setConfirmingType(null);
    setResettingType(item.resetType);
    try {
      await item.onReset();
      setSuccessfulType(item.resetType);
      const origin = rowResetButtonRefs.current[item.resetType];
      if (origin) burstCodingPlanQuotaResetConfetti(origin);
      // At the end of successful feedback, decide whether to stay based on the latest config: if there are still opportunities for the same type, stay in place and click to restore.
      // (The number of sheets and the earliest expiry are carried by the completion state), otherwise the line is closed. onReset only after status reconciliation is written
      // resolve, at this time config is already the readout after verification.
      const settleTimer = window.setTimeout(() => {
        const latest = resetItemsRef.current.find(
          (candidate) => candidate.resetType === item.resetType,
        );
        if (latest && isResetItemUsable(latest, Date.now())) {
          setResettingType(null);
          setSuccessfulType(null);
          return;
        }
        setExitingType(item.resetType);
        const removeTimer = window.setTimeout(() => {
          setResettingType(null);
          setSuccessfulType(null);
          setExitingType(null);
        }, ROW_EXIT_MS - SUCCESS_DISPLAY_MS);
        timersRef.current.push(removeTimer);
      }, SUCCESS_DISPLAY_MS);
      timersRef.current.push(settleTimer);
    } catch {
      // The failure reason and toast are handled uniformly by useCodingPlanQuotaResetUi; the pop-up box only returns to the clickable state.
      setResettingType(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="w-[min(480px,calc(100vw-2rem))] max-w-none gap-5"
        onEscapeKeyDown={(event) => {
          // Esc on the confirmation page only returns to the list, but does not directly close the entire pop-up box.
          if (confirmingItem) {
            event.preventDefault();
            setConfirmingType(null);
          }
        }}
      >
        <div className="flex min-w-0 items-center gap-1.5 pr-8">
          {confirmingItem ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="-ml-1.5"
              aria-label={intl.formatMessage({ id: "codingPlan.quotaReset.dialog.back" })}
              onClick={() => setConfirmingType(null)}
            >
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
            </Button>
          ) : null}
          <DialogTitle className="min-w-0 truncate text-ui-lg font-medium text-foreground">
            {intl.formatMessage({
              id: confirmingItem
                ? confirmTitleId(confirmingItem.resetType)
                : "codingPlan.quotaReset.dialog.title",
            })}
          </DialogTitle>
        </div>

        {confirmingItem ? (
          <section className="flex flex-col gap-5 animate-in fade-in-0 duration-150 motion-reduce:animate-none">
            {confirmingUsage ? (
              <div className="rounded-lg bg-surface p-4">
                <div className="text-ui-sm text-foreground-subtle">{confirmingUsage.label}</div>
                <div className="mt-2 flex items-center gap-2 tabular-nums">
                  <span className="text-ui-lg font-semibold leading-none text-foreground-subtle">
                    {confirmingUsage.value}
                  </span>
                  <ArrowRightIcon className="size-4 text-foreground-subtlest" aria-hidden="true" />
                  <span className="text-ui-lg font-semibold leading-none text-foreground">
                    {new Intl.NumberFormat(locale, { style: "percent" }).format(1)}
                  </span>
                </div>
              </div>
            ) : null}
            {confirmingItem.expiresAt !== null ? (
              // The server side /use always writes off the earliest expiration date and indicates the expiration date to let the user know which time it was used.
              <p className="text-ui-sm text-foreground-subtle">
                {intl.formatMessage(
                  { id: "codingPlan.quotaReset.dialog.confirmHint" },
                  {
                    date: new Intl.DateTimeFormat(locale, {
                      month: "long",
                      day: "numeric",
                    }).format(confirmingItem.expiresAt),
                  },
                )}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={intl.formatMessage({ id: "common.cancel" })}
                onClick={() => setConfirmingType(null)}
              >
                {intl.formatMessage({ id: "common.cancel" })}
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                aria-label={intl.formatMessage({ id: confirmTypeAriaId(confirmingItem.resetType) })}
                className="bg-success text-success-foreground hover:bg-success/80"
                onClick={() => {
                  if (Date.now() - confirmArmedAtRef.current < CONFIRM_ARM_DELAY_MS) return;
                  void resetLimit(confirmingItem);
                }}
              >
                {intl.formatMessage({ id: "codingPlan.quotaReset.confirm" })}
              </Button>
            </div>
          </section>
        ) : (
          <>
            <section
              aria-label={intl.formatMessage({ id: "codingPlan.quotaReset.dialog.remaining" })}
            >
              <div
                className={`grid gap-2 ${getContextQuotaMeterGridClass(config.usageItems.length)} max-sm:grid-cols-1`}
              >
                {config.usageItems.map((item) => (
                  <div key={item.id} className="min-w-0 rounded-lg bg-surface p-3">
                    <div className="truncate text-ui-sm text-foreground-subtle">{item.label}</div>
                    <div className="mt-2 flex min-w-0 items-baseline gap-1.5">
                      <span className="text-ui-lg font-semibold leading-none text-foreground">
                        {item.value}
                      </span>
                      {item.resetTime ? (
                        <span className="min-w-0 truncate text-ui-xs text-foreground-subtle">
                          {item.resetTime}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-background/50">
                      <div
                        className="h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none"
                        style={{
                          backgroundColor: item.color,
                          width: `${Math.max(0, Math.min(100, item.percentage ?? 0))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {visibleResetItems.length > 0 ? (
              <section
                aria-label={intl.formatMessage({ id: "codingPlan.quotaReset.dialog.resettable" })}
              >
                <div className="relative">
                  <div
                    ref={resetListRef}
                    className="max-h-[262px] overflow-y-auto overscroll-contain pr-1"
                    onScroll={updateScrollMasks}
                  >
                    {visibleResetItems.map((item) => {
                      const success = successfulType === item.resetType;
                      const isExiting = exitingType === item.resetType;
                      const effectiveProcessing =
                        item.processing || resettingType === item.resetType;
                      // The same type may hold multiple opportunities, but the server /use does not support specifying which one to write off, and the entry only retains
                      // The number of sheets and the earliest expiration time (after one sheet is written off, the remaining number of sheets/expiry will be carried by the completed state). explicit when there are multiple pictures
                      // Mark the number of tickets and "quickest" to prevent users from misreading the earliest expiry date as the unified expiration date for all opportunities.
                      const hasMultipleOpportunities = item.count > 1;
                      return (
                        <div
                          key={item.resetType}
                          className={`grid min-w-0 transition-[grid-template-rows,opacity] duration-200 ease-out last:[&>div]:pb-0 motion-reduce:transition-none ${
                            isExiting
                              ? "pointer-events-none grid-rows-[0fr] opacity-0"
                              : "grid-rows-[1fr] opacity-100"
                          }`}
                        >
                          <div className="min-h-0 overflow-hidden pb-2">
                            <div className="flex min-w-0 items-center gap-3 rounded-lg bg-surface p-3 transition-colors hover:bg-surface-hover">
                              <div className="min-w-0 flex-1">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <span className="truncate text-ui-base text-foreground">
                                    {intl.formatMessage({ id: resetTypeLabelId(item.resetType) })}
                                  </span>
                                  {hasMultipleOpportunities ? (
                                    <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-interaction-confirmation-surface px-1.5 text-ui-sm text-interaction-confirmation-foreground">
                                      {intl.formatMessage(
                                        { id: "codingPlan.quotaReset.dialog.itemCount" },
                                        { count: item.count },
                                      )}
                                    </span>
                                  ) : null}
                                </div>
                                <div className="mt-0.5 truncate text-ui-sm text-foreground-subtle tabular-nums">
                                  {/* Bugfix: After the last card is written off, the success/folding animation is still played, and there is no expiration time at this time;
                                It was once rendered as "0 seconds and expires in 0 minutes and 0 seconds". Use non-breaking spaces to maintain line height. */}
                                  {item.expiresAt === null
                                    ? "\u00a0"
                                    : intl.formatMessage(
                                        {
                                          id: hasMultipleOpportunities
                                            ? "codingPlan.quotaReset.dialog.expiresInSoonest"
                                            : "codingPlan.quotaReset.dialog.expiresIn",
                                        },
                                        {
                                          time: formatCodingPlanQuotaResetCountdown(
                                            getRemainingSeconds(item.expiresAt, now),
                                            intl.formatMessage,
                                          ),
                                        },
                                      )}
                                </div>
                              </div>
                              <Button
                                ref={(node) => {
                                  rowResetButtonRefs.current[item.resetType] = node;
                                }}
                                type="button"
                                variant="default"
                                size="sm"
                                aria-label={
                                  success
                                    ? intl.formatMessage({ id: "codingPlan.quotaReset.success" })
                                    : intl.formatMessage({ id: resetTypeAriaId(item.resetType) })
                                }
                                className="bg-success text-success-foreground hover:bg-success/80"
                                disabled={Boolean(
                                  success ||
                                  effectiveProcessing ||
                                  (resettingType !== null && resettingType !== item.resetType),
                                )}
                                onClick={() => {
                                  confirmArmedAtRef.current = Date.now();
                                  setConfirmingType(item.resetType);
                                }}
                              >
                                {success ? (
                                  <>
                                    <CheckIcon className="size-3.5" aria-hidden="true" />
                                    {intl.formatMessage({ id: "codingPlan.quotaReset.completed" })}
                                  </>
                                ) : effectiveProcessing ? (
                                  <LoaderCircle
                                    className="size-3.5 animate-spin motion-reduce:animate-none"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  intl.formatMessage({ id: "codingPlan.quotaReset.reset" })
                                )}
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-0 top-0 z-10 h-8 bg-gradient-to-b from-popover to-transparent transition-opacity duration-150 ${
                      scrollMasks.top ? "opacity-100" : "opacity-0"
                    }`}
                  />
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 h-8 bg-gradient-to-t from-popover to-transparent transition-opacity duration-150 ${
                      scrollMasks.bottom ? "opacity-100" : "opacity-0"
                    }`}
                  />
                </div>
              </section>
            ) : null}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
