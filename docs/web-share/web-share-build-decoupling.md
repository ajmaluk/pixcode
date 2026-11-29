# Share Independent construction and CUA Dependency on borders

## Status

- Status: Achieved
- Scope: Share Build dependent on static landing pages
- Do not change: Share API, Outh protocol, Desktop import, cell phone `/remote`Full Web entrance

## Current issues

Historic version `build:web-share` Passed `packages/web/src/main.tsx` Builds the full Web application. Current Switch to Independent `@pixcode/web-share` (b) Entry points; Share Reuse Only `@pixcode/share-ui` Type of agreement, authentication/Share API Client and read-only presentation, no longer entering full Web CUA Reliance closed.

```text
History: @pixcode/web -> @pixcode/client / @pixcode/ui -> @pixcode/services -> @pixcode/pixcode-cua
Current: @pixcode/web-share -> @pixcode/share-ui / @pixcode/shared
      @pixcode/web       -> @pixcode/client / @pixcode/ui -> @pixcode/services -> @pixcode/pixcode-cua
```

## Target boundary

- `@pixcode/web-share` Include only Share Route, Preview API, Outlook callback and read-only time lines.
- Share Build do not declare, parse or download `@pixcode/services` and `@pixcode/pixcode-cua`.
- `@pixcode/share-ui` Provision Share Read-only entrance required; Desktop/Remote Continue to use complete `@pixcode/ui`.
- Share A full web shared protocol type and confirmed read-only display is achieved and no running service is shared.
- Timeline Read-only `message.tsx` Static references to file link menus that will `@pixcode/rpc` Take it in the bag. Share Directly point with a vite alias `packages/rpc/src`(Dockerfile only copys the source code; rpc does not depend on the three parties. Do not render this menu when there are no servicees, so run without creating RPC Channels.
- `packages/shared/src/app-control` Value Import `@pixcode/session-control/contracts`. Share Use vite to point to `packages/session-control/src/contract.ts`Dockerfile copy of the package `src` and `package.json`Other `imports` Field Parsing `#session-control/*` Sub-routines; The only three-party dependent zod has been installed by shared.
- New `@pixcode/*` Value Import into Share When closed, both vite aliases and Dockerfile must be registered `COPY`and use `docker build -f Dockerfile.web-share .` Validation; The complete local working area is built to cover the missing. Click Dockerfile when it is not possible to pull the basic mirror COPY The list executes the same install as the bild after the empty directory reconstruction file layout.
- Remote V4 Build From Workspace `packages/pixcode-cua` Build CUA, does not involve private Git with evidence.

## Build links

```text
Dockerfile.web-share
  -> pnpm install --frozen-lockfile --filter @pixcode/web-share...
  -> pnpm --filter @pixcode/web-share build
  -> nginx static image
```

Dockerfile in three paragraphs:`sources`(`FROM scratch`, consolidate all source codes COPY)→ `builder`(Only press) package.json Install dependency, again `COPY --from=sources /app ./` Build after merging source at once) `runtime`(nginx). Source COPY I have to stay. `sources` Stage: BuildKit in Jenkins Pod returns native snapshotter with a complete disk copy of node_modules (approximately 80 seconds per layer measured), 13 scattered COPY Cumulatively about 17 minutes, over 20 minutes overtime. Add Share Add Source Input to `sources` phase, not after installation.

`.npmrc` Yes. `node-linker=hoisted`,`--filter` Do not crop lockfile flat; CUA This post is part of our special coverage Global Voices 2011. Share Mirrors don't need guit, BuildKit secret, or Jenkins. `packages/pixcode-cua`.

## Receiving and Inspection

- Share Mirror Build Command does not contain CUA secret.
- Share Build does not visit any Git repository.
- `/cn/share`,`/share`, callback, mock fixture and resource paths remain available.
- Full Web and Remote The construction of v4 depends on the same boundary.
- Share Host, Agent, service or remote session.
