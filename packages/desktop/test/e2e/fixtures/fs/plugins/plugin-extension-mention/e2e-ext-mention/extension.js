// E2E extension fixture (docs/plugins/extension-host.md §16.6): Pure JS, no build required.
// The command search is the target of a composer.mention entry: parameter { query }, returning an array of candidates.
// The shorter the query, the slower the return (wait 1.5 seconds for each missing word, and return immediately for more than 4 words): when inputting quickly, the results of the old query arrive later than the new query.
// E2E uses this to verify that the Renderer only uses the latest one. Runtime evidence is written to the log (E2E_MENTION_*), and things other than candidate content are not recorded.
const SLOW_STEP_MS = 1500;
const FAST_LENGTH = 4;

export function activate(ctx) {
  ctx.commands.register("search", async ({ scope, args }) => {
    const query = String(args?.query ?? "");
    const delay = Math.max(0, FAST_LENGTH - query.length) * SLOW_STEP_MS;
    ctx.log.info(
      `E2E_MENTION_QUERY q=${JSON.stringify(query)} scope=${scope.kind}:${scope.sessionId ?? ""} delay=${delay}`,
    );
    await new Promise((resolve) => setTimeout(resolve, delay));
    ctx.log.info(`E2E_MENTION_DONE q=${JSON.stringify(query)}`);
    const tag = query || "all";
    return [1, 2, 3].map((n) => ({
      id: `${tag}-${n}`,
      label: `E2E ${tag} #${n}`,
      description: `Candidate ${n} for "${query}"`,
      icon: "file-text",
      insertText: `E2E_MENTION_INSERT[${tag}#${n}]`,
    }));
  });
}

export function deactivate() {}
