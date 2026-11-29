# Auto-drive non-project dialogue workspaces on start-up (replaced default items)

## Overview

Restart first on startup `lastWorkspaceSession`; If there is no work area to restore, ensure that there is a presence `<dataBaseDir>/.pixcode/workspace/default`Here. `workspacePurpose=conversation` Activate and preheat. UI maintains "no item selected" and users can speak directly.

## Criteria for judgement

- `lastWorkspaceSession.length > 0` Normal resumption of last session
- `lastWorkspaceSession.length === 0` or settings files do not exist.

## Scope of the Platform

(b) Priority for Desktop (Electron); Web keeps the same startup semantic.

## Service Layer Changes

### fileService Extension

Yes. `IFileService` Provide methods such as:

```typescript
interface IFileService {
  ensureConversationWorkspace(): Promise<{
    path: string;
    created: boolean;
    workspacePurpose: "conversation";
  }>;
}
```

#### `ensureConversationWorkspace()`

- Inspection `<dataBaseDir>/.pixcode/workspace/default` Existence
- Cannot initialise Evolution's mail component. `mkdir` Create, return `{ path, created: true }`
- Existing: Return `{ path, created: false }`

This method is et cetera, and repeated calls do not produce additional side effects.

### Settings write bindings

- `recentProjects` and `lastOpenTabs` Could be written in the same working area chain
- Settings Updates must be serialized to avoid later writing patches overwrite the previous field

## Desktop Launch Entry

Desktop reads settings:

1. `lastWorkspaceSession.length > 0` , do not assign new path, give it to the renderer to resume normal session
2. `lastWorkspaceSession.length === 0` , ensure that the backing path exists and transmits the complete review to the renderer, as Agent warmup target

There are only two main paths to start: to resume the session or to enter the default working area directly.

## Related documents

| Documentation                                   | Changes                                             |
| ----------------------------------------------- | --------------------------------------------------- |
| `packages/services/src/file/fileService.ts`     | Create a path to workspace and so on                |
| `packages/shared/src/protocol.ts`               | Increase `WorkspacePurpose` With pesisted decryptor |
| `packages/desktop/src/main/startupWorkspace.ts` | Reconstruct Sessions on Startup/Conversion fallback |
| `packages/desktop/src/main/index.ts`            | Access to start-down logic                          |

I'll see you at the complete current design. [2026-07-10-non-project-conversation-workspace-design.md](./2026-07-10-non-project-conversation-workspace-design.md).
