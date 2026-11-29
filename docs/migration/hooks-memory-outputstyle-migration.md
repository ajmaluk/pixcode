# Hooks, Memory and OutputStyle migration progress

## Completed work

### 1. Type definition migration

The following types of definitions have been moved to `packages/shared/src`:

- `hooks.ts` - Hooks Relevant Type Definitions
- `memory.ts` - Memoory related type definition
- `output-style.ts` - OutputStyle related type definition

These types are already `packages/shared/src/index.ts`, you can use it throughout the project.

### 2. Service-level migration

The migration of all three services has been completed and is consistent with the current project structure:

#### Hooks Services (Hooks Service)`packages/services/src/hooks/`)

- `hooks.ts` - Service interface definition and description
- `hooksService.ts` - Service realization
  - Hooks configuration format conversion compatible with Claude Code
  - Supports the reading, saving and enable/disable administration of the Hooks configuration
  - Configure Save in `<workspace>/.claude/settings.json`
  - Enabled to save status in `<workspace>/.claude/settings.local.json`

#### Memoory Service (Perhaps)`packages/services/src/memory/`)

- `memory.ts` - Service interface definition and description
- `memoryService.ts` - Service realization
  - Supports pressing anent to load memory files
  - Case sensitive file check
  - Configure Save in `<workspace>/MEMORY.md`

#### OutputStyle Service`packages/services/src/output-style/`)

- `outputStyle.ts` - Service interface definition and description
- `outputStyleService.ts` - Service realization
  - Inline 3 styles: Default, Excelnatory, Learning
  - Support user-defined styles
  - Configure Save in `~/.claude/output-styles/`

### 3. Store migration

Completed all three store migrations at `packages/ui/src/store`:

#### `hooksStore.ts`

- Status Management: Hooks List, Enable Status, Load Status
- Operation: Add, Update, Delete, Switch Enabled
- Repetition-proof loading mechanisminflightLoads)

#### `memoryStore.ts`

- Status Management: memory content, current angent ID
- Operation: Load, Save, Clear
- Press Workspace + angent cache

#### `outputStyleStore.ts`

- Status Management: Style List, Active Styles
- Operation: Add, Update, Delete, Set Active Styles
- Internal Style + User Custom Style

### 4. Service channel registration

Already `packages/shared/src/channels.ts`, and add:

- `Hooks: "hooks"`
- `Memory: "memory"`
- `OutputStyle: "output-style"`

### 5. Service export configuration

Already `packages/services/src/index.ts` Export all services and interfaces

### 6. Registration of service examples

Already `packages/services/src/node.ts` of:

- Import interface and achieve
- Yes. `createLocalServiceCollection` 3 new services registered in

## Work to be done

### 7. UI component migration

We need to move the following components to `packages/ui/src/settings`:

- `SettingsHooks` - Hooks Setup Main Component
- `HooksList` - Hooks List Component
- `HooksConfiguration` - Hooks Configuration Component
- Memoory and OutlookStyle-related components

### 8. Integrated testing

Upon completion of the above-mentioned work, it is necessary to:

- Test the reading and writing of the Hooks configuration
- Test memory reading and writing
- Test outputstyle switch
- Test and PixCode app-server Integration of systems

### 9. Soft connection support (optional)

If soft connection functions need to be supported, refer to:

- `packages/services/src/skills/skillsService.ts` Medium `ensureSymlinkDirectory` Functions
- Use Windows platform `junction`, other platforms used `dir`

## • Recovered problems

### Question: Always load application at startup

\*\* Reason: Services created but not registered in service containers

**Solution**:

1. Yes. `packages/services/src/node.ts` Import service interfaces and realizations
2. Yes. `createLocalServiceCollection` Register three new services in the function

** Documents modified**:

- `packages/services/src/node.ts`
  - Add Import statement
  - Register service to ServiceCollection

## Structure note

### Configure File Location

- **Hooks Configuration**: `<workspace>/.claude/settings.json`
- **Hooks Enabled **: `<workspace>/.claude/settings.local.json`
- **Memory**: `<workspace>/MEMORY.md` (or the corresponding file name of another agent)
- **OutputStyle**: `~/.claude/output-styles/` Under Directory `.md` Documentation

### Current Project Configuration Directory

Current Project Usage `~/.pixcode/v2/` As a master profile directory, but for workspace level configuration, workspace is still used under the workspace directory `.claude/` Table of contents.

## Follow-up recommendations

1. ** Prioritization**:
   - Memoory Service Level first (relatively simple)
   - Finish OutputStyle Service
   - Finalize Store and Component Migration

2. **According recommendations**
   - References `packages/services/src/skills/skillsService.ts` and implementation of the Convention
   - References `packages/services/src/plugins/pluginsService.ts` Soft connection achieved
   - Use the current project service level mode instead of using Tauri directly at the front end API

3. ** Test strategy**:
   - Start with a module to test the certification service layer.
   - And then we'll run an integration test to verify the complete process.
   - Finally perform UI testing to validate user interaction

## Relevant documents

### References to old projects

- `E:\GitProject\z-work\src\types\hooks.ts`
- `E:\GitProject\z-work\src\types\memory.ts`
- `E:\GitProject\z-work\src\types\output-style.ts`
- `E:\GitProject\z-work\src\stores\hooks.ts`
- `E:\GitProject\z-work\src\stores\memory.ts`
- `E:\GitProject\z-work\src\stores\output-style.ts`
- `E:\GitProject\z-work\src\services\hooks.ts`

### Current project moved file

- `packages/shared/src/hooks.ts`
- `packages/shared/src/memory.ts`
- `packages/shared/src/output-style.ts`
- `packages/services/src/hooks/hooksService.ts`

## Attention

1. **Soft connection achieved**: needs to be used on Windows platform `junction` Type, other platforms used `dir` Type.

2. ** Path processing**: Ensure the correct handling of workspace paths, especially in remote workspace settings.

3. ** Error management**: Unusual situations such as the absence of documents and inadequate authority need to be properly addressed.

4. ** Performance optimization**: Consider using a cache mechanism to avoid frequent document reading and writing operations.
