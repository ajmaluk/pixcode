# Development of environmental start-up guidelines

## Problem solved

We have repaired the problem of service registration, and the application should now be operational.

### Fix Content

Yes. `packages/services/src/node.ts` Added:

1. Import interfaces for three new services and achieve them
2. Yes. `createLocalServiceCollection` Examples of registered services

## Start the process.

1. ** Clean-up and restructuring** (recommended):

```bash
# Clear cache
cd packages/desktop
rm -rf node_modules/.vite .vite

# Return to the project root directory
cd ../..

# Increase memory limit and start
$env:NODE_OPTIONS="--max-old-space-size=4096"
pnpm run dev:desktop
```

2. ** If memory problems are still encountered**:

```powershell
# Close all terminal windows
# Open new PowerShell
$env:NODE_OPTIONS="--max-old-space-size=4096"
pnpm run dev:desktop
```

## Functions Completed

All core structures have been completed:

### Service level

- Hooks Services - Manage Claude Code Hooks Configuration
- Memory Service - Management MEMORY.md Documentation
- OutputStyle Service - Manage Output Styles

### Store Layer

- ✅ hooksStore - Hooks Status Management
- ✅ memoryStore - Memoory Status Management
- ✅ outputStyleStore - OutputStyle Status Management

### Configure File Location

- Hooks: `<workspace>/.claude/settings.json`
- Memory: `<workspace>/MEMORY.md`
- OutputStyle: `~/.claude/output-styles/`

## Follow-up

The remaining tasks are mainly UI tiers:

1. Move Settings Page Component
2. Integrated testing to verify complete functionality

## Check if the application is normal

After start-up, check the following functions:

- [ ] Apply normal opening of main interface
- [ ] No TypeScript Compiler Error
- [ ] No service-related error on console

If you have a problem, see the console error log.
