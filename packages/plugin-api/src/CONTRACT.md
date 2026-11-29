# Plugin Types Package `@pixcode-dev/plugin-api`

Design details in `docs/plugins/extension-host.md` §17.9.

- The four entrypoints (root, `/manifest`, `/sessions`, `/protocol-v4`) contain only `export type { … } from`, sourced solely from `@pixcode/shared/extension-host` and `@pixcode/shared/pixcode-protocol-v4`. Do not hand-write types or export runtime values; add new types in the protocol module first.
- `package.json` version equals `EXTENSION_API_VERSION` (engineering test `test/version.test.ts`). Bump both together when the capability table changes.
- In-repo consumers read `src` (tsconfig `paths` + project references); external consumers read `dist` built by `pnpm --filter @pixcode-dev/plugin-api build`: protocol declarations are all inlined, with only `zod` as a dependency.
- Published to npm manually by the user; version equals `EXTENSION_API_VERSION`, and published versions are frozen (`docs/plugins/plugin-publishing.md` §3.3, §5).
