import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { buildRewardsUrl, resolveRewardsOrigin, PIXCODE_ENV } from "@pixcode/shared";
import { usePlatform } from "@/hooks/usePlatform.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { usePixCodeStore } from "@/store/StoreProvider.js";
import { resolveTheme } from "@/useTheme.js";
import { RewardsWebview } from "@/rewards/RewardsWebview.js";
import { logger } from "@/logger.js";

const RewardsContext = createContext<(() => Promise<void>) | null>(null);
export const useOpenRewards = () => useContext(RewardsContext);
export function RewardsProvider({ children, desktop }: { children: ReactNode; desktop: boolean }) {
  const [opened, setOpened] = useState(false);
  const platform = usePlatform();
  const { locale } = usePixCodeIntl();
  const theme = usePixCodeStore((s) => s.theme);
  const user = usePixCodeStore((s) => s.user);
  const loginAttempt = usePixCodeStore((s) => s.loginEntryAttempt);
  const requestLogin = usePixCodeStore((s) => s.requestLoginEntry);
  // The marketing instance will be rebuilt after logging in; the continuation intention is held by the window-level Provider and cannot be hung on the old controller.
  const pendingLogin = useRef<number | null>(null);
  const openPage = useCallback(async () => {
    if (desktop) setOpened(true);
    else
      await platform.openExternal(
        buildRewardsUrl(
          resolveRewardsOrigin({ env: PIXCODE_ENV }),
          locale,
          resolveTheme(theme) === "dark" ? "pixcode-dark" : "pixcode-light",
        ),
      );
  }, [desktop, platform, locale, theme]);
  const open = useCallback(async () => {
    if (!user) {
      if (pendingLogin.current === null)
        pendingLogin.current = requestLogin(undefined, "app-login");
      return;
    }
    pendingLogin.current = null;
    await openPage();
  }, [user, requestLogin, openPage]);
  useEffect(() => {
    const pending = pendingLogin.current;
    if (pending === null || !loginAttempt) return;
    if (
      loginAttempt.id !== pending ||
      loginAttempt.status === "cancelled" ||
      loginAttempt.status === "failed"
    ) {
      pendingLogin.current = null;
      return;
    }
    if (loginAttempt.status === "succeeded" && user) {
      pendingLogin.current = null;
      void openPage().catch((error) =>
        logger.warn("[rewards] Failed to open after logging in", { error }),
      );
    }
  }, [loginAttempt, user, openPage]);
  return (
    <RewardsContext.Provider value={open}>
      {children}
      {opened && <RewardsWebview onClose={() => setOpened(false)} />}
    </RewardsContext.Provider>
  );
}
