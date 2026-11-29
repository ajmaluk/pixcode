import { useEffect, useRef, useState } from "react";
import type { AppSettings } from "@pixcode/shared";
import type { useOnboardingRecordService } from "@/hooks/useOnboardingRecordService.js";
import { logger } from "@/logger.js";

/**
 * Boot trigger determination: when the current user has no entry in the local record needsOnboarding=true (null means asynchronous
 * Judging).
 *
 * Covert semantics (docs/onboarding-record-spec.md §6, second revision in 2026-10): timeout, rejection,
 * If the record service is unavailable, it will be conservatively judged as false - failure only means "the result is unknown", and users must not be disturbed based on this. old implementation
 * Returning to the settings judgment (!onboardingOccupation) will misjudge old users who have not filled in the guidance as needing guidance.
 * (Online dev case: The login moment is judged earlier than the task index backfill, shouldOnboard returns true and the old user is mistakenly fired;
 * settings is a second entry into the same conflict). Really new users start up again late in the failure scenario at worst; real results
 * Cover as usual upon arrival. The 3-second release budget is separated from the decision round: the deadline is established in the first pending decision round and shared across rounds
 * (Only the remaining budget will be used if the identity change triggers a rerun). The budget ends after the judgment result is generated. If there is a result, the remaining budget will be used in subsequent rounds.
 * Timeout no longer takes effect.
 *
 * Return [needsOnboarding, markOnboarded]: markOnboarded sets the judgment to false after the boot save is successful.
 * (The record has been placed, and this session will no longer be triggered).
 */
export function useOnboardingTrigger(options: {
  onboardingRecord: ReturnType<typeof useOnboardingRecordService>;
  userId: string | null;
  loadDeviceMid: () => string;
  update: (patch: Partial<AppSettings>) => Promise<void>;
}): [boolean | null, () => void] {
  const { onboardingRecord, userId, loadDeviceMid, update } = options;
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean | null>(null);
  // The userId of the last determination is recorded, and backfilling only occurs after the identity actually changes (see backfilling conditions below).
  const lastSyncedUserIdRef = useRef<string | null | undefined>(undefined);
  // State mirroring: The timeout callback reads "whether the judgment result has been generated" to prevent the closure from capturing stale state.
  const needsOnboardingRef = useRef<boolean | null>(null);
  needsOnboardingRef.current = needsOnboarding;
  // The release budget (deadline time) is separated from the judgment round: only the remaining budget is used when a rerun is triggered by changes in userId/service instance.
  // The main interface blocking time will not be re-granted; the budget will end after the judgment result is generated, and the timeout of subsequent rounds will be covered when there is a result.
  // No longer effective - the released main interface or the boot in progress cannot be turned over.
  const releaseDeadlineRef = useRef<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    // The service is unavailable (old test double / unregistered host) and it is conservatively judged not to boot: old users must not play.
    // New users should wait for the installation to be repaired before starting reloading next time or go to the settings page to enter manually.
    if (!onboardingRecord) {
      setNeedsOnboarding(false);
      return;
    }
    // shouldOnboard uses RPC, and the call will hang when the host does not bring onboarding-record channel.
    // Rendering null during the judgment will block the main interface of the suspected first-run user into a black screen, so it is allowed to wait for 3 seconds.
    // Timeout conservatively determines "no guidance": timeout only means "unknown result", and users are not allowed to be disturbed based on this (really new users will be guided at any time).
    // The real result is to reload the ammunition, and the main interface will be displayed first for a few seconds, which is an acceptable price).
    if (needsOnboardingRef.current === null) {
      releaseDeadlineRef.current ??= Date.now() + 3000;
    }
    const deadline = releaseDeadlineRef.current;
    const timeout =
      deadline === null
        ? null
        : setTimeout(
            () => {
              if (cancelled || needsOnboardingRef.current !== null) return;
              releaseDeadlineRef.current = null;
              logger.warn(
                "[occupation-onboarding] shouldOnboard times out and is conservatively judged as not booting",
              );
              setNeedsOnboarding(false);
            },
            Math.max(0, deadline - Date.now()),
          );
    // Login redirection: The boot (null entry) when not logged in is handed over to the currently logged in user, and the same person will not be booted repeatedly.
    // It must be determined after await is completed, otherwise shouldOnboard will misjudge the need for guidance when reading the file before claiming.
    onboardingRecord
      .claimAnonymousRecord()
      .catch((cause: unknown) => {
        logger.warn("[occupation-onboarding] Failed to claim anonymous boot record", {
          error: String(cause),
        });
      })
      .then(() => onboardingRecord.shouldOnboard(loadDeviceMid()))
      .then(
        (result) => {
          if (!cancelled) {
            releaseDeadlineRef.current = null;
            setNeedsOnboarding(result);
          }
          // Change the account to restore the user preferences: settings do not distinguish between users. After A completes the answer, B triggers the guidance and the settings will be changed to
          // B's answer; when switching back to A, press record to fill in the most recent answer. If synchronization fails, only logs will be left.
          // Only backfill when "last time was another non-empty identity" (A→B straight cut, B→logout). null→id no backfill: start OAuth
          // Recovery and running login share this sequence and are indistinguishable. It is better to have less backfilling - manual modifications have been written back by each entrance.
          // record (record=latest preference), the missing backfill only affects edge scenarios such as "logging in to the old account after entering the apikey state".
          const previousUserId = lastSyncedUserIdRef.current;
          lastSyncedUserIdRef.current = userId;
          if (!cancelled && !result && previousUserId != null && previousUserId !== userId) {
            void onboardingRecord
              .syncSettingsFromRecord()
              .then((patch) => {
                if (cancelled || !patch) return;
                return update(patch);
              })
              .catch((cause: unknown) => {
                logger.warn("[occupation-onboarding] Failed to sync preferences by record", {
                  error: String(cause),
                });
              });
          }
        },
        (cause) => {
          // Failure in judgment only means "unknown result", conservative judgment does not guide: the old implementation returns to settings judgment
          // (!onboardingOccupation), old users who have not filled in the guidance will be accidentally ejected - it must be the same as "old users"
          // "Do not bounce" conflict, and the credibility of the settings snapshot is also questionable when it fails.
          logger.warn(
            "[occupation-onboarding] shouldOnboard check failed, conservatively judged as not booting",
            {
              error: String(cause),
            },
          );
          if (!cancelled) {
            releaseDeadlineRef.current = null;
            setNeedsOnboarding(false);
          }
        },
      )
      .finally(() => {
        if (timeout !== null) clearTimeout(timeout);
      });
    return () => {
      cancelled = true;
      if (timeout !== null) clearTimeout(timeout);
    };
    // Rerun condition = judgment context (service instance/identity/device id); rerun only refreshes the judgment context and does not reset it.
    // Release budget (see releaseDeadlineRef). Does not rely on settings: settings no longer participate in qualification determination
    // (spec §6), only the UI used by the caller to "enter the main interface directly without waiting for judgment" is released.
  }, [onboardingRecord, userId, loadDeviceMid]);
  return [
    needsOnboarding,
    () => {
      // If the user completes the guidance and saves it successfully, the judgment result will be generated and the release budget will be completed to prevent the remaining rounds from being flipped.
      releaseDeadlineRef.current = null;
      setNeedsOnboarding(false);
    },
  ];
}
