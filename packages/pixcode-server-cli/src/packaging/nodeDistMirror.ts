/**
 * Single resolution point for the Node dist download mirror (within this package).
 *
 * Shares the same convention and default with `PIXCODE_NODE_DIST_MIRROR` in `.gitlab/ci/00-workflow.yml`,
 * `nodeDistBase()` in `scripts/prepare-prebuilds.mjs`, and `DEFAULT_MIRROR` in `scripts/cua-helper-sea-base.mjs`.
 * All four must stay in sync — the CI variable overrides the code default, so if they diverge,
 * changing the code default has no effect in CI.
 *
 * `stageCli.ts` and `scripts/prepare-prebuilds.mjs` previously hardcoded `https://nodejs.org/dist`,
 * which macOS CI runners cannot reach (`UND_ERR_CONNECT_TIMEOUT`, 10s).
 * Both prepare-prebuilds and stage:remote-assets jobs failed on this path, only masked by cache hits.
 *
 * Kept as a separate module rather than inside stageCli.ts because stageCli.ts ends with top-level `await main()`,
 * which executes on import and cannot be imported in tests.
 */
export const DEFAULT_NODE_DIST_BASE = "https://cdn.npmmirror.com/binaries/node";

export function resolveNodeDistBase(env: NodeJS.ProcessEnv = process.env): string {
  const mirror = env.PIXCODE_NODE_DIST_MIRROR?.trim();
  return (mirror || DEFAULT_NODE_DIST_BASE).replace(/\/+$/u, "");
}
