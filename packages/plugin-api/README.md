# @pixcode-dev/plugin-api

Type definitions for PixCode plugin extensions. The package has types only; it has no runtime code.

## Install

```sh
npm install --save-dev @pixcode-dev/plugin-api
```

## Entries

| Import                                | Types                                                        |
| ------------------------------------- | ------------------------------------------------------------ |
| `@pixcode-dev/plugin-api`             | `ExtensionContext`, `Disposable`, scopes, views, error codes |
| `@pixcode-dev/plugin-api/manifest`    | The manifest `extension` key, slots, grants                  |
| `@pixcode-dev/plugin-api/sessions`    | Session projection, session action inputs and results        |
| `@pixcode-dev/plugin-api/protocol-v4` | Conversation rows, context composition, generation metrics   |

```ts
import type { ExtensionContext } from "@pixcode-dev/plugin-api";

export function activate(ctx: ExtensionContext): void {
  ctx.commands.register("hello", () => ctx.log.info("hello"));
}
```

Use `import type` only. The package has no JavaScript.

## Versions

The package version is the plugin API version of PixCode. Set `extension.engines.pixcode` in the plugin manifest to the version you build against, for example `"^1.4.0"`.

- A new capability or a new optional field raises the minor version.
- A removed capability or a changed meaning raises the major version.
- PixCode loads an extension only when its plugin API version satisfies `engines.pixcode`.
