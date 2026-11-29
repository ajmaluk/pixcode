import { useEffect, useMemo, useRef, useState } from "react";
import type { ConversationRow, SessionPhase } from "@pixcode/shared/pixcode-protocol-v4";
import {
  applyConversationFindHighlights,
  applySearchResultHighlight,
  clearConversationFindHighlights,
  clearSearchResultHighlight,
  getMountedConversationFindRow,
  scrollConversationFindRangeIntoView,
} from "@/v4/conversationFindHighlightDom.js";
import {
  createConversationFindIndexBuilder,
  findConversationMatchIndexByKey,
  getConversationFindMatchKey,
  resolveConversationFindActiveIndex,
  resolveSearchResultHighlightMatch,
  type ConversationFindMatch,
  type ConversationFindMatchKey,
} from "@/v4/conversationFindIndex.js";
import type {
  ConversationTurnRenderUnit,
  ConversationTurnRenderUnitsPartition,
} from "@/v4/conversationTurnRenderUnits.js";
import type {
  ChatSearchResultHighlightRequest,
  ConversationFindMatchState,
} from "@/v4/legacyChatViewTypes.js";
import { useAssistantCodeCommentFeatureEnabled } from "@/AssistantCodeCommentFeatureProvider.js";

const FIND_AUTO_LOAD_ROW_LIMIT = 1200;
const SEARCH_RESULT_HIGHLIGHT_DURATION_MS = 3000;

export interface UseConversationTimelineFindOptions {
  rootRef: React.RefObject<HTMLElement | null>;
  /** Render unit partitioned by "History + Tailwheel"; history segment references remain unchanged between streaming frames. */
  renderUnits: ConversationTurnRenderUnitsPartition;
  rows: readonly ConversationRow[];
  mountedRowsKey: string;
  canLoadOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder?: () => Promise<void> | void;
  sessionPhase?: SessionPhase;
  conversationFindQuery: string;
  conversationFindActiveIndex: number;
  conversationFindNavigationRequestId: number;
  onConversationFindMatchStateChange?: (state: ConversationFindMatchState) => void;
  searchResultHighlightRequest?: ChatSearchResultHighlightRequest | null;
  onSearchResultHighlightDone?: (requestId: number) => void;
  scrollToUnit: (unitIndex: number) => void;
  isMountedLayoutMeasured: () => boolean;
}

function normalizeSearchResultSnippet(text: string): string {
  return text
    .replace(/^\.{3}/, "")
    .replace(/\.{3}$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function sourceTextContainsSnippet(sourceText: string, snippet: string): boolean {
  const normalizedSnippet = normalizeSearchResultSnippet(snippet).toLocaleLowerCase();
  if (!normalizedSnippet) {
    return false;
  }
  return normalizeSearchResultSnippet(sourceText).toLocaleLowerCase().includes(normalizedSnippet);
}

type UnitFindCache = Map<
  string,
  { unit: ConversationTurnRenderUnit; source: ConversationFindMatch[]; loadedRowCount: number }
>;

/**
 * Appends a range of unit hits to matches in global order, returning the sum of the loadedRowCount of these units.
 * Reason for repair: streaming delta will only change the current running turn; the full-text index of the stable turn can be reused.
 * Avoid scanning the entire history for each token, causing the long session renderer main thread to be continuously occupied.
 * The unit that is not running sequentially finds the previous hit in the lookups and writes it to nextCache; the unit that is running is rebuilt each time.
 */
function appendUnitFindMatches({
  units,
  indexOffset,
  matches,
  cacheKeyPrefix,
  lookups,
  nextCache,
  build,
}: {
  units: readonly ConversationTurnRenderUnit[];
  indexOffset: number;
  matches: ConversationFindMatch[];
  cacheKeyPrefix: string;
  lookups: readonly UnitFindCache[];
  nextCache: UnitFindCache;
  build: (unit: ConversationTurnRenderUnit) => {
    matches: ConversationFindMatch[];
    loadedRowCount: number;
  };
}): number {
  let loadedRowCount = 0;
  units.forEach((unit, offset) => {
    const unitIndex = indexOffset + offset;
    const cacheKey = `${cacheKeyPrefix}:${unit.key}`;
    // Historical revisions retain the turn key, but the body has changed; cache must follow immutable projection identity expiration.
    const cached = unit.isRunning
      ? undefined
      : lookups.map((cache) => cache.get(cacheKey)).find((entry) => entry?.unit === unit);
    const unitIndexResult = cached
      ? { matches: cached.source, loadedRowCount: cached.loadedRowCount }
      : build(unit);
    if (!unit.isRunning) {
      nextCache.set(
        cacheKey,
        cached ?? {
          unit,
          source: unitIndexResult.matches,
          loadedRowCount: unitIndexResult.loadedRowCount,
        },
      );
    }
    loadedRowCount += unitIndexResult.loadedRowCount;
    for (const match of unitIndexResult.matches) {
      // Newly constructed hits have not yet been released and the position is directly completed; cached hits are only copied when the window position changes.
      // High-frequency short queries can produce a large number of results, and all objects cannot be copied unconditionally after the same build round.
      if (!cached) {
        match.globalIndex = matches.length;
        match.unitIndex = unitIndex;
      }
      matches.push(
        match.globalIndex === matches.length && match.unitIndex === unitIndex
          ? match
          : { ...match, globalIndex: matches.length, unitIndex },
      );
    }
  });
  return loadedRowCount;
}

export function useConversationTimelineFind({
  rootRef,
  renderUnits,
  rows,
  mountedRowsKey,
  canLoadOlder,
  loadingOlder,
  onLoadOlder,
  sessionPhase,
  conversationFindQuery,
  conversationFindActiveIndex,
  conversationFindNavigationRequestId,
  onConversationFindMatchStateChange,
  searchResultHighlightRequest,
  onSearchResultHighlightDone,
  scrollToUnit,
  isMountedLayoutMeasured,
}: UseConversationTimelineFindOptions) {
  const buildFindIndex = useMemo(() => createConversationFindIndexBuilder(), []);
  // Fixed empty index when not looked up: effects that depend on it will not rerun with every streaming frame.
  const emptyFindIndex = useMemo(() => buildFindIndex([], ""), [buildFindIndex]);
  const codeCommentCardsEnabled = useAssistantCodeCommentFeatureEnabled();
  const findStable = sessionPhase !== "running" && sessionPhase !== "prewarming";
  const normalizedFindQuery = conversationFindQuery.trim().toLocaleLowerCase();
  // The historical segment and the tail segment each retain only the units of the current segment; the units migrated between the two segments are hit by the other party's table.
  const historyFindCacheRef = useRef<UnitFindCache>(new Map());
  const tailFindCacheRef = useRef<UnitFindCache>(new Map());
  // Root cause of the bug: It was originally built based on all render units. Even if the cache keys were not searched, the cache keys had to be compiled round by round. The cost of streaming frames increased linearly with history.
  // If the history segment hits the cache, it will be referenced by history, and only the tail segment will be rebuilt for each frame; if it is not searched, a fixed empty index will be returned directly.
  const historyFindIndex = useMemo(() => {
    const matches: ConversationFindMatch[] = [];
    if (!normalizedFindQuery) {
      // When the search is closed, the unit and hit of the last query will no longer be retained (before the modification, only the unit of the current window will be retained for each call).
      if (historyFindCacheRef.current.size > 0) historyFindCacheRef.current = new Map();
      return { matches, loadedRowCount: 0 };
    }
    const nextCache: UnitFindCache = new Map();
    const loadedRowCount = appendUnitFindMatches({
      units: renderUnits.history,
      indexOffset: 0,
      matches,
      cacheKeyPrefix: `${normalizedFindQuery}:${codeCommentCardsEnabled}`,
      lookups: [historyFindCacheRef.current, tailFindCacheRef.current],
      nextCache,
      build: (unit) =>
        buildFindIndex([unit], conversationFindQuery, {
          projectAssistantCodeComments: codeCommentCardsEnabled,
        }),
    });
    // Only the current window is retained, and the clipped historical hits are not allowed to continue to occupy the cache.
    historyFindCacheRef.current = nextCache;
    return { matches, loadedRowCount };
  }, [
    buildFindIndex,
    codeCommentCardsEnabled,
    conversationFindQuery,
    normalizedFindQuery,
    renderUnits.history,
  ]);
  const conversationFindIndex = useMemo(() => {
    if (!normalizedFindQuery) {
      if (tailFindCacheRef.current.size > 0) tailFindCacheRef.current = new Map();
      return emptyFindIndex;
    }
    const matches = [...historyFindIndex.matches];
    const nextCache: UnitFindCache = new Map();
    // The tail segment is usually the last round that is running, and running units are not cached; the completed units in the tail segment are reused like the historical segment.
    const tailRowCount = appendUnitFindMatches({
      units: renderUnits.tail,
      indexOffset: renderUnits.history.length,
      matches,
      cacheKeyPrefix: `${normalizedFindQuery}:${codeCommentCardsEnabled}`,
      lookups: [tailFindCacheRef.current, historyFindCacheRef.current],
      nextCache,
      build: (unit) =>
        buildFindIndex([unit], conversationFindQuery, {
          projectAssistantCodeComments: codeCommentCardsEnabled,
        }),
    });
    tailFindCacheRef.current = nextCache;
    return {
      query: normalizedFindQuery,
      matches,
      matchCount: matches.length,
      loadedRowCount: historyFindIndex.loadedRowCount + tailRowCount,
    };
  }, [
    buildFindIndex,
    codeCommentCardsEnabled,
    conversationFindQuery,
    emptyFindIndex,
    historyFindIndex,
    normalizedFindQuery,
    renderUnits,
  ]);
  const searchResultFindIndex = useMemo(
    () =>
      findStable && searchResultHighlightRequest
        ? buildFindIndex(
            [...renderUnits.history, ...renderUnits.tail],
            searchResultHighlightRequest.query,
            { projectAssistantCodeComments: codeCommentCardsEnabled },
          )
        : emptyFindIndex,
    [
      buildFindIndex,
      codeCommentCardsEnabled,
      emptyFindIndex,
      findStable,
      renderUnits,
      searchResultHighlightRequest,
    ],
  );
  const [resolvedFindActiveIndex, setResolvedFindActiveIndex] = useState(-1);
  const findActiveKeyRef = useRef<ConversationFindMatchKey | null>(null);
  const lastFindQueryRef = useRef("");
  const lastExternalActiveIndexRef = useRef(conversationFindActiveIndex);
  const lastFindScrollKeyRef = useRef("");
  const lastFindHighlightScrollKeyRef = useRef("");
  const lastFindAutoLoadAttemptRef = useRef("");
  const lastSearchResultAutoLoadAttemptRef = useRef("");
  const searchResultAppliedRequestRef = useRef<number | null>(null);
  const searchResultScrollRequestRef = useRef<number | null>(null);
  const searchResultCleanupTimerRef = useRef<number | undefined>(undefined);
  const activeFindMatch =
    resolvedFindActiveIndex >= 0
      ? (conversationFindIndex.matches[resolvedFindActiveIndex] ?? null)
      : null;

  useEffect(() => {
    if (!conversationFindIndex.query) {
      findActiveKeyRef.current = null;
      lastFindQueryRef.current = "";
      lastFindScrollKeyRef.current = "";
      lastFindHighlightScrollKeyRef.current = "";
      setResolvedFindActiveIndex(-1);
      clearConversationFindHighlights();
      onConversationFindMatchStateChange?.({ matchCount: 0, activeIndex: -1 });
      return;
    }

    const queryChanged = lastFindQueryRef.current !== conversationFindIndex.query;
    const externalActiveIndexChanged =
      lastExternalActiveIndexRef.current !== conversationFindActiveIndex;
    let nextActiveIndex = resolveConversationFindActiveIndex(
      conversationFindIndex,
      conversationFindActiveIndex,
    );

    if (!queryChanged && !externalActiveIndexChanged) {
      const rebasedIndex = findConversationMatchIndexByKey(
        conversationFindIndex,
        findActiveKeyRef.current,
      );
      if (rebasedIndex >= 0) {
        nextActiveIndex = rebasedIndex;
      }
    }

    const activeMatch =
      nextActiveIndex >= 0 ? (conversationFindIndex.matches[nextActiveIndex] ?? null) : null;
    findActiveKeyRef.current = getConversationFindMatchKey(activeMatch);
    lastFindQueryRef.current = conversationFindIndex.query;
    lastExternalActiveIndexRef.current = nextActiveIndex;
    setResolvedFindActiveIndex(nextActiveIndex);
    onConversationFindMatchStateChange?.({
      matchCount: conversationFindIndex.matchCount,
      activeIndex: nextActiveIndex,
    });
  }, [conversationFindActiveIndex, conversationFindIndex, onConversationFindMatchStateChange]);

  useEffect(() => {
    if (
      !findStable ||
      !conversationFindIndex.query ||
      !canLoadOlder ||
      loadingOlder ||
      rows.length >= FIND_AUTO_LOAD_ROW_LIMIT
    ) {
      return;
    }
    const attemptKey = `${conversationFindIndex.query}:${rows[0]?.rowId ?? "none"}:${rows.length}`;
    if (lastFindAutoLoadAttemptRef.current === attemptKey) {
      return;
    }
    lastFindAutoLoadAttemptRef.current = attemptKey;
    void onLoadOlder?.();
  }, [canLoadOlder, conversationFindIndex.query, findStable, loadingOlder, onLoadOlder, rows]);

  useEffect(() => {
    if (!conversationFindIndex.query || !activeFindMatch) {
      return;
    }
    // Root cause of the bug: Single-hit loopback only updates the DOM highlight request, and there is no Range to scroll after leaving the virtual window.
    // Explicit navigation also drives virtual window positioning; passive hit reporting still deduplicates the same requests.
    const scrollKey = `${conversationFindNavigationRequestId}:${conversationFindIndex.query}:${activeFindMatch.rowId}:${activeFindMatch.rowMatchIndex}:${activeFindMatch.unitIndex}`;
    if (lastFindScrollKeyRef.current === scrollKey) {
      return;
    }
    lastFindScrollKeyRef.current = scrollKey;
    scrollToUnit(activeFindMatch.unitIndex);
  }, [
    activeFindMatch,
    conversationFindIndex.query,
    conversationFindNavigationRequestId,
    scrollToUnit,
  ]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !conversationFindIndex.query) {
      clearConversationFindHighlights();
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const activeRange = applyConversationFindHighlights({
        root,
        query: conversationFindQuery,
        matches: conversationFindIndex.matches,
        activeMatch: activeFindMatch,
      });
      const highlightScrollKey = `${conversationFindNavigationRequestId}:${conversationFindIndex.query}:${activeFindMatch?.rowId ?? "none"}:${activeFindMatch?.rowMatchIndex ?? -1}:${activeFindMatch?.unitIndex ?? -1}`;
      // Mounting does not mean that the layout has been accounted for; centering will use outgoing coordinates while the dimensions are still estimates.
      // The actual layout of this batch is used to confirm the handover, and the size submission is awakened by mountedRowsKey and does not rely on a fixed delay.
      if (
        lastFindHighlightScrollKeyRef.current !== highlightScrollKey &&
        isMountedLayoutMeasured()
      ) {
        // Height measurement compensation is suspended when the width changes, and the target may be squeezed out of the virtual window by the height of the front row.
        // Only unfinished requests are relocated with the measurement submission; once in place, the user rolls away and cannot be pulled back again.
        // The source Markdown tag and link address may not have a DOM Range; the mounted target must end the request,
        // Otherwise, the user will be pulled back repeatedly after scrolling away and triggering the window update. Coarse positioning will continue only if the target row is not mounted.
        if (
          !activeRange &&
          activeFindMatch &&
          !getMountedConversationFindRow(root, activeFindMatch.rowId)
        ) {
          scrollToUnit(activeFindMatch.unitIndex);
          return;
        }
        lastFindHighlightScrollKeyRef.current = highlightScrollKey;
        if (activeRange) scrollConversationFindRangeIntoView(activeRange);
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [
    activeFindMatch,
    conversationFindIndex,
    conversationFindQuery,
    conversationFindNavigationRequestId,
    mountedRowsKey,
    isMountedLayoutMeasured,
    scrollToUnit,
    rootRef,
  ]);

  useEffect(() => {
    const request = searchResultHighlightRequest;
    if (
      !request ||
      !findStable ||
      !canLoadOlder ||
      loadingOlder ||
      rows.length >= FIND_AUTO_LOAD_ROW_LIMIT
    ) {
      return;
    }
    const snippet = request.snippet?.trim();
    const shouldLoadMore = snippet
      ? !searchResultFindIndex.matches.some((match) =>
          sourceTextContainsSnippet(match.sourceText, snippet),
        )
      : searchResultFindIndex.matchCount === 0;
    if (shouldLoadMore) {
      const attemptKey = `${request.requestId}:${rows[0]?.rowId ?? "none"}:${rows.length}`;
      if (lastSearchResultAutoLoadAttemptRef.current === attemptKey) {
        return;
      }
      lastSearchResultAutoLoadAttemptRef.current = attemptKey;
      void onLoadOlder?.();
    }
  }, [
    canLoadOlder,
    findStable,
    loadingOlder,
    onLoadOlder,
    rows,
    searchResultFindIndex,
    searchResultHighlightRequest,
  ]);

  useEffect(() => {
    const request = searchResultHighlightRequest;
    if (!request || !findStable) {
      clearSearchResultHighlight();
      searchResultAppliedRequestRef.current = null;
      searchResultScrollRequestRef.current = null;
      if (searchResultCleanupTimerRef.current !== undefined) {
        window.clearTimeout(searchResultCleanupTimerRef.current);
        searchResultCleanupTimerRef.current = undefined;
      }
      return;
    }

    const match = resolveSearchResultHighlightMatch(searchResultFindIndex, request);
    const snippet = request.snippet?.trim();
    const snippetFound = snippet
      ? searchResultFindIndex.matches.some((candidate) =>
          sourceTextContainsSnippet(candidate.sourceText, snippet),
        )
      : true;
    const canStillLoad = canLoadOlder && rows.length < FIND_AUTO_LOAD_ROW_LIMIT && !loadingOlder;
    if (snippet && !snippetFound && (canStillLoad || loadingOlder)) {
      return;
    }
    if (!match) {
      if (!canStillLoad) {
        onSearchResultHighlightDone?.(request.requestId);
      }
      return;
    }

    if (searchResultScrollRequestRef.current !== request.requestId) {
      searchResultScrollRequestRef.current = request.requestId;
      scrollToUnit(match.unitIndex);
    }

    if (searchResultAppliedRequestRef.current === request.requestId) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const root = rootRef.current;
      if (!root) {
        return;
      }
      const range = applySearchResultHighlight({
        root,
        query: request.query,
        match,
      });
      if (!isMountedLayoutMeasured()) {
        return;
      }
      // Historical search results also distinguish between unmounted and non-highlightable to avoid permanent preemption of scrolling without Range requests.
      if (!range && !getMountedConversationFindRow(root, match.rowId)) {
        scrollToUnit(match.unitIndex);
        return;
      }
      searchResultAppliedRequestRef.current = request.requestId;
      if (searchResultCleanupTimerRef.current !== undefined) {
        window.clearTimeout(searchResultCleanupTimerRef.current);
        searchResultCleanupTimerRef.current = undefined;
      }
      if (!range) {
        clearSearchResultHighlight();
        onSearchResultHighlightDone?.(request.requestId);
        return;
      }
      scrollConversationFindRangeIntoView(range);
      searchResultCleanupTimerRef.current = window.setTimeout(() => {
        clearSearchResultHighlight();
        onSearchResultHighlightDone?.(request.requestId);
        searchResultCleanupTimerRef.current = undefined;
      }, SEARCH_RESULT_HIGHLIGHT_DURATION_MS);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [
    canLoadOlder,
    findStable,
    loadingOlder,
    mountedRowsKey,
    isMountedLayoutMeasured,
    onSearchResultHighlightDone,
    rootRef,
    rows,
    scrollToUnit,
    searchResultFindIndex,
    searchResultHighlightRequest,
  ]);

  useEffect(() => {
    return () => {
      clearConversationFindHighlights();
      clearSearchResultHighlight();
      if (searchResultCleanupTimerRef.current !== undefined) {
        window.clearTimeout(searchResultCleanupTimerRef.current);
      }
    };
  }, []);
}
