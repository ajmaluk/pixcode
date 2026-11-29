# Development of solutions to common environmental problems

## Question: Vite memory distribution failed

```
[vite] memory allocation of 668992 bytes failed
```

### Solution 1: Increase Node.js Memory limitations (recommended)

Run in Windows PowerShell:

```powershell
$env:NODE_OPTIONS="--max-old-space-size=4096"
pnpm run dev:desktop
```

Or in... CMD Running:

```cmd
set NODE_OPTIONS=--max-old-space-size=4096
pnpm run dev:desktop
```

### Solution 2: Cleanup Cache

```bash
# Clear Vite cache
cd packages/desktop
rm -rf node_modules/.vite
rm -rf .vite

# Clear project-level cache
cd ../..
rm -rf node_modules/.cache

# Then restart
pnpm run dev:desktop
```

### Solve 3: Restart Terminal

Sometimes the current terminal window is closed and opening a new terminal can solve the problem.

## Question: Type error

If you see a type error, try first:

```bash
# Rebuild dependent packages
pnpm run build

# Or just build the shared package
cd packages/shared
pnpm run build
```

## Moved function

We have successfully migrated the following core architecture:

- Hooks Service and Store
- Memoory Services and Store
- OutputStyle Service and Store

### Configure File Location

- Hooks: `<workspace>/.claude/settings.json`
- Memory: `<workspace>/MEMORY.md`
- OutputStyle: `~/.claude/output-styles/`

### Follow-up

The main remaining tasks are:

1. UI Component Migration
2. Registration of service examples
3. Integrated testing
