import {
  COMMANDS_URI,
  PLANS_URI,
  PV24H_URI,
  type AnalyticsRange,
  SITES_URI,
  USAGE_URI,
  type SiteCommand,
  type SitesError,
  type SitesResult,
} from "../contract.ts";
import { createRoot } from "react-dom/client";
import { connectHost, type Route, type SitesHost } from "./host.ts";
import { resolveLocale, translator, type MessageKey } from "./i18n.ts";
import {
  ANALYTICS_MAX_RETRIES,
  ANALYTICS_RETRY_MS,
  coverKey,
  errorView,
  LOG_POLL_MS,
  pv24hBatches,
  type AnalyticsPending,
  type SiteAnalytics,
  type SitesPV24h,
  pollInterval,
  type Deployment,
  type DeploymentLogs,
  type Page,
  type Plans,
  type Site,
  type SiteCover,
  type Usage,
} from "./model.ts";
import { App, type ViewActions, type ViewState } from "./views.tsx";

const TOAST_MS = 2_500;
const NAME_MAX = 100;

function initialState(route: Route): ViewState {
  return {
    route,
    query: "",
    commands: [],
    logs: [],
    logsDone: false,
    badge: { saving: false },
    covers: {},
    pv24h: {},
    analytics: {},
    analyticsRange: "7d",
  };
}

async function start(): Promise<void> {
  const root = createRoot(document.getElementById("root")!);
  // During the handshake, the host may push hostContext changes first. There is no host at this time, and redrawing is skipped.
  let host: SitesHost | undefined;
  let state = initialState({ page: "list" });
  // +1 for every page change or manual refresh; in-flight requests and timers for old pages will discard the results when they see the code name has changed.
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The retry timer for statistics background calculation is separate from page polling: the site page is polling the site status at the same time.
  // One retry timer per interval: computing in one interval cannot cancel retries in another interval.
  const analyticsTimers: Partial<
    Record<AnalyticsRange, ReturnType<typeof setTimeout>>
  > = {};
  const clearAnalyticsTimers = () => {
    for (const id of Object.values(analyticsTimers)) clearTimeout(id);
  };
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let logOffset = 0;

  const render = () => {
    if (!host) return;
    const context = host.context();
    const locale = resolveLocale(context?.locale);
    root.render(
      <App
        state={state}
        view={{
          t: translator(locale),
          locale,
          timeZone: context?.timeZone,
          actions,
        }}
      />,
    );
  };
  const update = (patch: Partial<ViewState>) => {
    state = { ...state, ...patch };
    render();
  };

  /** Unified processing of read failures; returning undefined indicates that the caller should not use this result again. */
  const accept = <T,>(
    result: SitesResult<T>,
    current: number,
  ): T | undefined => {
    if (current !== generation) return undefined;
    if ("data" in result) return result.data;
    const view = errorView(result.error);
    if (view.kind === "page") update({ statusPage: view.key });
    else if (view.kind === "missing") navigate({ page: "list" });
    else
      update({
        bar: {
          key: "sites.error.network",
          ...(view.logid ? { logid: view.logid } : {}),
        },
      });
    return undefined;
  };
  const read = async <T,>(uri: string, current: number) =>
    accept(await host!.read<T>(uri), current);
  const ok = (current: number) => {
    if (current === generation && (state.bar || state.statusPage))
      update({ bar: undefined, statusPage: undefined });
  };

  const schedule = (current: number, ms: number, task: () => Promise<void>) => {
    if (current !== generation) return;
    clearTimeout(timer);
    timer = setTimeout(() => void task(), ms);
  };

  // The cover page being read (deployment id); removed when reading fails, refresh and try again next time.
  const coverLoads = new Set<string>();
  /** Read covers that have not yet been cached by these sites. The cover is cached according to the deployment id, regardless of the page code: the read results are still retained after changing the page. */
  function loadCovers(sites: readonly Site[]): void {
    for (const site of sites) {
      const key = coverKey(site);
      if (!key || key in state.covers || coverLoads.has(key)) continue;
      coverLoads.add(key);
      void host!
        .read<SiteCover | null>(`${SITES_URI}/${site.id}/cover`)
        .then((result) => {
          coverLoads.delete(key);
          if (!("data" in result) || !result.data) return;
          // When the site deploys another version while reading, it gets the newly deployed cover and caches it according to its own id.
          const { deploymentId, contentType, data } = result.data;
          const src = `data:${contentType};base64,${data}`;
          update({ covers: { ...state.covers, [deploymentId]: src } });
        });
    }
  }

  // The PV (site ID) of the past 24 hours that is being read; after reading (success or failure), it will be recorded in state.pv24h, and there will be no repeated reading.
  const pv24hLoads = new Set<string>();
  /** Read the last 24 hours of PVs that are not available on these sites, up to 20 per batch. If it fails, it will be recorded as null and "-" will be displayed. No error will be reported and no retry will be performed. */
  function loadPV24h(siteIds: readonly string[]): void {
    const missing = siteIds.filter(
      (id) => !(id in state.pv24h) && !pv24hLoads.has(id),
    );
    for (const batch of pv24hBatches(missing)) {
      for (const id of batch) pv24hLoads.add(id);
      void host!
        .read<SitesPV24h>(`${PV24H_URI}?siteIds=${batch.join(",")}`)
        .then((result) => {
          const values: Record<string, number | null> = {};
          for (const id of batch) {
            pv24hLoads.delete(id);
            values[id] = null;
          }
          if ("data" in result)
            for (const item of result.data.items)
              values[item.siteId] = item.pv24h;
          update({ pv24h: { ...state.pv24h, ...values } });
        });
    }
  }

  /**
   * Read statistics for an interval. If the server does not complete the calculation within 5 seconds, it will return to computing and read again every 3 seconds, up to about 1 minute;
   * 3613 or the local display fails after timeout, and the global error bar is not displayed. Intervals with existing results will not be re-read (the server caches them for 10 minutes and clears them when refreshing).
   */
  async function loadAnalytics(
    siteId: string,
    range: AnalyticsRange,
    current: number,
    attempt = 0,
  ): Promise<void> {
    const existing = state.analytics[range];
    if (attempt === 0 && existing && existing.status !== "failed") return;
    const set = (value: ViewState["analytics"][AnalyticsRange]) =>
      update({ analytics: { ...state.analytics, [range]: value } });
    if (attempt === 0) set({ status: "loading" });
    const result = await host!.read<SiteAnalytics | AnalyticsPending>(
      `${SITES_URI}/${siteId}/analytics?range=${range}`,
    );
    if (current !== generation) return;
    if ("data" in result) {
      if (result.data.status === "ready") return set(result.data);
      if (attempt + 1 >= ANALYTICS_MAX_RETRIES)
        return set({ status: "failed" });
      clearTimeout(analyticsTimers[range]);
      analyticsTimers[range] = setTimeout(
        () => void loadAnalytics(siteId, range, current, attempt + 1),
        ANALYTICS_RETRY_MS,
      );
      return;
    }
    // Identity, version, and site are not processed uniformly; the rest (3613, network) are only prompted in the statistics area.
    const view = errorView(result.error);
    if (view.kind !== "bar") accept(result, current);
    else set({ status: "failed" });
  }

  async function loadList(current: number): Promise<void> {
    const sites = await read<Page<Site>>(SITES_URI, current);
    if (!sites)
      return schedule(
        current,
        pollInterval(state.sites?.items.map((s) => s.latestDeployment) ?? []),
        () => loadList(current),
      );
    // Polling only refreshes the first page; subsequent pages that have been loaded are retained and merged by id.
    const rest =
      state.sites?.items.filter(
        (site) => !sites.items.some((fresh) => fresh.id === site.id),
      ) ?? [];
    const keepMore = (state.sites?.items.length ?? 0) > sites.items.length;
    update({
      sites: {
        items: [...sites.items, ...(keepMore ? rest : [])],
        nextCursor: keepMore ? state.sites!.nextCursor : sites.nextCursor,
      },
    });
    ok(current);
    loadCovers(state.sites!.items);
    loadPV24h(state.sites!.items.map((site) => site.id));
    schedule(
      current,
      pollInterval(state.sites!.items.map((site) => site.latestDeployment)),
      () => loadList(current),
    );
  }

  async function loadSite(siteId: string, current: number): Promise<void> {
    const [site, deployments] = await Promise.all([
      read<Site>(`${SITES_URI}/${siteId}`, current),
      read<Page<Deployment>>(`${SITES_URI}/${siteId}/deployments`, current),
    ]);
    if (site && deployments) {
      const more = (state.deployments?.items ?? []).filter(
        (old) => !deployments.items.some((fresh) => fresh.id === old.id),
      );
      const keepMore =
        (state.deployments?.items.length ?? 0) > deployments.items.length;
      update({
        site,
        deployments: {
          items: [...deployments.items, ...(keepMore ? more : [])],
          nextCursor: keepMore
            ? state.deployments!.nextCursor
            : deployments.nextCursor,
        },
      });
      ok(current);
    }
    schedule(current, pollInterval([state.site?.latestDeployment]), () =>
      loadSite(siteId, current),
    );
  }

  async function loadDeployment(
    siteId: string,
    deploymentId: string,
    current: number,
  ): Promise<void> {
    const base = `${SITES_URI}/${siteId}/deployments/${deploymentId}`;
    const [deployment, logs] = await Promise.all([
      read<Deployment>(base, current),
      read<DeploymentLogs>(`${base}/logs?offset=${logOffset}`, current),
    ]);
    if (deployment) update({ deployment });
    if (logs) {
      logOffset = logs.nextOffset;
      update({ logs: [...state.logs, ...logs.entries], logsDone: logs.done });
    }
    if (deployment && logs) ok(current);
    // Stop when the log is read and the deployment is completed; otherwise, press nextOffset after 2 seconds to continue.
    if (
      !(
        logs?.done &&
        deployment &&
        (deployment.status === "success" || deployment.status === "failed")
      )
    )
      schedule(current, LOG_POLL_MS, () =>
        loadDeployment(siteId, deploymentId, current),
      );
  }

  async function loadSiteOnce(siteId: string, current: number): Promise<void> {
    const [site, deployments] = await Promise.all([
      read<Site>(`${SITES_URI}/${siteId}`, current),
      read<Page<Deployment>>(`${SITES_URI}/${siteId}/deployments`, current),
    ]);
    if (site) update({ site });
    if (deployments) update({ deployments });
  }

  async function loadUsage(current: number): Promise<void> {
    const usage = await read<Usage>(USAGE_URI, current);
    if (usage) {
      update({ usage });
      ok(current);
    }
  }

  /**
   * The package table is only used on the usage page. If it fails, it will not be accepted. Accept: It does not affect the usage above. Failure will be displayed locally and the global error bar will not pop up.
   * Identity class failures are driven by concurrent read usage on the status page. The usage page is re-read every time, and existing results are retained for display.
   */
  async function loadPlans(current: number): Promise<void> {
    // If it failed last time, go back to the loading state, and there will be feedback when you click Retry.
    if (state.plans === "failed") update({ plans: undefined });
    const result = await host!.read<Plans>(PLANS_URI);
    if (current !== generation) return;
    if ("data" in result) update({ plans: result.data });
    else if (state.plans === undefined) update({ plans: "failed" });
  }

  async function loadCommands(): Promise<void> {
    const result = await host!.read<SiteCommand[]>(COMMANDS_URI);
    if ("data" in result) update({ commands: result.data });
  }

  function enter(route: Route): void {
    generation += 1;
    const current = generation;
    clearTimeout(timer);
    clearAnalyticsTimers();
    logOffset = 0;
    if (route.page === "list") {
      void loadList(current);
      void loadUsage(current);
    } else if (route.page === "usage") {
      void loadUsage(current);
      void loadPlans(current);
    } else if (route.page === "site") {
      void loadSite(route.siteId, current);
      // The badge switch depends on badgeRemovable.
      if (!state.usage) void loadUsage(current);
      // The statistics page reads the selected interval; the "visit data" of the overview uses the PV of the last 24 hours and the last 7 days.
      if (route.tab === "analytics")
        void loadAnalytics(route.siteId, state.analyticsRange, current);
      else if (route.tab !== "deployments") {
        loadPV24h([route.siteId]);
        void loadAnalytics(route.siteId, "7d", current);
      }
    } else {
      void loadDeployment(route.siteId, route.deploymentId, current);
      // The site header and tab page are still displayed at the top of the deployment details page. The site is only read once and does not follow log polling.
      if (state.site?.id !== route.siteId)
        void loadSiteOnce(route.siteId, current);
      if (!state.usage) void loadUsage(current);
    }
  }

  function navigate(route: Route): void {
    const sameSite =
      (route.page === "site" || route.page === "deployment") &&
      state.site?.id === route.siteId;
    state = {
      ...initialState(route),
      commands: state.commands,
      usage: state.usage,
      plans: state.plans,
      sites: state.sites,
      covers: state.covers,
      pv24h: state.pv24h,
      ...(sameSite
        ? {
            site: state.site,
            deployments: state.deployments,
            // Only the calculated range will be taken away: loading requests and retries belong to the old generation and will be discarded, leaving them in circles.
            analytics: Object.fromEntries(
              Object.entries(state.analytics).filter(
                ([, value]) => value?.status === "ready",
              ),
            ),
            analyticsRange: state.analyticsRange,
          }
        : {}),
    };
    host!.saveRoute(route);
    render();
    enter(route);
  }

  function toast(key: MessageKey): void {
    clearTimeout(toastTimer);
    update({ toast: translator(resolveLocale(host!.context()?.locale))(key) });
    toastTimer = setTimeout(() => update({ toast: undefined }), TOAST_MS);
  }

  /** Universal fallback when write operation fails: status page for identity and version issues, other local prompts. */
  function writeFailed(error: SitesError): boolean {
    const view = errorView(error);
    if (view.kind === "page") {
      update({ statusPage: view.key });
      return true;
    }
    if (view.kind === "missing") {
      navigate({ page: "list" });
      return true;
    }
    return false;
  }

  const actions: ViewActions = {
    navigate,
    refresh: () => {
      // The statistics and PV servers are cached for 10 minutes. They are also read again when manually refreshed to get the new results after the cache expires.
      update({
        bar: undefined,
        statusPage: undefined,
        analytics: {},
        pv24h: {},
      });
      void loadCommands();
      enter(state.route);
    },
    setQuery: (query) => update({ query }),
    copy: (text, key) =>
      void host!
        .copy(text)
        .then((copied) => toast(copied ? key : "sites.error.copy")),
    openLink: (url) => host!.openLink(url),
    loadMoreSites: () => {
      const cursor = state.sites?.nextCursor;
      const current = generation;
      if (!cursor) return;
      void read<Page<Site>>(
        `${SITES_URI}?cursor=${encodeURIComponent(cursor)}`,
        current,
      ).then((page) => {
        if (!page) return;
        update({
          sites: {
            items: [...state.sites!.items, ...page.items],
            nextCursor: page.nextCursor,
          },
        });
        loadCovers(page.items);
        loadPV24h(page.items.map((site) => site.id));
      });
    },
    loadMoreDeployments: () => {
      const cursor = state.deployments?.nextCursor;
      const site = state.site;
      const current = generation;
      if (!cursor || !site) return;
      void read<Page<Deployment>>(
        `${SITES_URI}/${site.id}/deployments?cursor=${encodeURIComponent(cursor)}`,
        current,
      ).then((page) => {
        if (page)
          update({
            deployments: {
              items: [...state.deployments!.items, ...page.items],
              nextCursor: page.nextCursor,
            },
          });
      });
    },
    startRename: () => update({ rename: { saving: false } }),
    cancelRename: () => update({ rename: undefined }),
    saveRename: (name) => {
      const site = state.site;
      const value = name.trim();
      if (!site || !state.rename) return;
      if (!value || value.length > NAME_MAX)
        return update({
          rename: { saving: false, error: "sites.site.nameInvalid" },
        });
      if (value === site.name) return update({ rename: undefined });
      update({ rename: { saving: true } });
      void host!.renameSite(site.id, value).then((result) => {
        if ("data" in result) {
          update({ rename: undefined, site: result.data as Site });
          return;
        }
        if (writeFailed(result.error)) return;
        const error: MessageKey =
          result.error.code === 3611
            ? "sites.site.nameRejected"
            : result.error.code === 3001
              ? "sites.site.nameInvalid"
              : "sites.error.action";
        update({ rename: { saving: false, error } });
      });
    },
    setBadgeVisible: (visible) => {
      const site = state.site;
      if (!site) return;
      // First display according to the user's choice, and roll back if it fails.
      update({
        site: { ...site, badgeHidden: !visible },
        badge: { saving: true },
      });
      void host!.setBadgeHidden(site.id, !visible).then((result) => {
        if ("data" in result) {
          update({ site: result.data as Site, badge: { saving: false } });
          return;
        }
        update({ site, badge: { saving: false } });
        if (writeFailed(result.error)) return;
        update({
          badge: {
            saving: false,
            error:
              result.error.code === 3608
                ? "sites.site.badgeRejected"
                : "sites.error.action",
          },
        });
      });
    },
    setAnalyticsRange: (range) => {
      const site = state.site;
      update({ analyticsRange: range });
      if (site) void loadAnalytics(site.id, range, generation);
    },
    startDelete: () => update({ remove: { saving: false } }),
    cancelDelete: () => update({ remove: undefined }),
    confirmDelete: () => {
      const site = state.site;
      if (!site || !state.remove) return;
      update({ remove: { saving: true } });
      void host!.deleteSite(site.id).then((result) => {
        if ("data" in result) {
          const sites = state.sites && {
            ...state.sites,
            items: state.sites.items.filter((item) => item.id !== site.id),
          };
          state = { ...state, sites, remove: undefined };
          navigate({ page: "list" });
          toast("sites.delete.done");
          return;
        }
        // If it no longer exists (it was deleted elsewhere), it is considered deleted successfully and returned to the list.
        if (result.error.code === 3601) {
          navigate({ page: "list" });
          return;
        }
        if (writeFailed(result.error)) return;
        update({
          remove: {
            saving: false,
            error:
              result.error.code === 3610
                ? "sites.delete.inProgress"
                : "sites.error.action",
          },
        });
      });
    },
  };

  const connected = await connectHost(render);
  host = connected;
  state = initialState(connected.initialRoute());
  render();
  void loadCommands();
  enter(state.route);
}

void start();
