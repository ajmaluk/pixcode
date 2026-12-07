# Desktop renderer CSP and WASM highlighting

Status: implemented with this change.

## Product rule

The desktop renderer must render syntax-highlighted file previews and code blocks. Shiki
highlights with the oniguruma WebAssembly engine (`packages/ui/src/lib/diffsHighlighterEngine.ts`,
`shikiHighlighter.ts`) because the pure JavaScript engine fills V8 code space and eventually
crashes long-lived renderer and diff workers.

The renderer Content-Security-Policy is therefore the smallest policy that allows that
bundled WASM to compile:

- `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'`
- no `'unsafe-eval'` and no remote script origins
- `eval` and `new Function` remain blocked

A preview must not fail silently. If WASM is blocked, the renderer surfaces the underlying
`CompileError`; the preview pane and code blocks must not stay blank.

## Owners and interfaces

- Policy owner: `packages/desktop/src/renderer/index.html`. This meta tag is the single source
  of the desktop renderer CSP; the Web build has no CSP meta and is unchanged.
- Consumers: `packages/ui/src/lib/diffsHighlighterEngine.ts` selects `shiki-wasm`;
  `packages/ui/src/lib/shikiHighlighter.ts` creates the highlighter used by chat code blocks
  and file preview.
- Failure evidence: renderer console reports
  `CompileError: WebAssembly.instantiate(): ... 'unsafe-eval' is not an allowed source ...`
  and the diffs shadow tree stays empty while `file.readTextFile` succeeds.

## Acceptance

1. The source and built `out/renderer/index.html` contain `'wasm-unsafe-eval'` in `script-src`
   and never contain `'unsafe-eval'`.
2. Opening a text file from a project's file tree shows the file contents in the side pane; no
   `CompileError` appears in the renderer console.
3. Chat code blocks and diffs highlight instead of rendering unhighlighted or blank content.
4. `eval("1")` under the renderer policy still fails; only WASM compilation is relaxed.

## Out of scope

- Allowing arbitrary WebAssembly from remote origins.
- Changing plugin sandbox or MCP Apps CSP, which keep their per-resource relaxations.
