# dep-refs: Variable-level export reference query script

## Background

Large-scale re-engineering is under way, requiring a large number of code deletions. Gaps in existing tools:

- `scripts/dependency-graph.mjs`(already, line 460) to only ** file level**, unable to answer"`createBotSession` Who used this particular export?"
- `pnpm knip` Can list ** completely unused**export but not tell ** who uses ** and therefore cannot support the "I'm going to change/delete X, who will be affected" judgement
- `grep` The search for a name can be contaminated with the same variable, the notes, the string.

I need one. CLI: give an export symbol with an accurate list of all references (based on TS LanguageService, not text matching).

## Objective / Non-target

**Target:**

- Here. `<file>:<exportName>`, list all references (including files, rows, columns, code segments)
- All reports for a document (list before file deleted)
- JSON Output, let angent use Read/jq Consumption
- Distinguishing between common references and re-export

** Non-target:**

- Do Not Replace `dependency-graph.mjs`(document level) and `knip`(unused testing)
- Do not process dynamic `import()` or string references
- Do not make full-scale pre-generation maps (Query as required)

## Design

### Add File & Command

New Document `scripts/dep-refs.mjs`(estimate ~200 rows, based on `ts-morph`). Do Not Modify `dependency-graph.mjs`.

`package.json` Add script:

```json
"dep:refs": "node scripts/dep-refs.mjs"
```

New dependence: `pnpm add -D ts-morph`

### CLI Form

```bash
# Check all references to export (core usage)
pnpm dep:refs <file>:<exportName>

# List all exports of the file
pnpm dep:refs --list-exports <file>

# JSON output
pnpm dep:refs <file>:<exportName> --json
pnpm dep:refs --list-exports <file> --json

# Optional: Reduce scanning range to speed up
pnpm dep:refs <file>:<exportName> --scope packages/services
```

### Output (human reading)

Query single symbol:

```
createBotSession  (function, exported at packages/services/src/bots/botsService.ts:12)

References (3):
  packages/services/src/node.ts:42:8
    > const session = await createBotSession(opts)
  packages/services/test/botsService.messageFlow.test.ts:15:22
    > await createBotSession({ id: '1' })
  packages/server/src/routes/bots.ts:88:14
    > createBotSession(req.body)

Re-exports (1):
  packages/services/src/index.ts:5
    > export { createBotSession } from './bots/botsService'

Note: static analysis only. Dynamic import() and string-based usage not detected.
```

Zero references:

```
oldHelper  (function, exported at .../botsService.ts:87)

References (0). Safe to delete (no static references and no re-exports).
```

`--list-exports`:

```
packages/services/src/bots/botsService.ts

Exports (4):
  createBotSession   function    line 12
  BotSessionOptions  type        line 5
  DEFAULT_TIMEOUT    const       line 3
  closeBotSession    function    line 87
```

### JSON Output schema

```json
{
  "symbol": {
    "name": "createBotSession",
    "kind": "function",
    "file": "packages/services/src/bots/botsService.ts",
    "line": 12
  },
  "references": [
    {
      "file": "packages/services/src/node.ts",
      "line": 42,
      "col": 8,
      "snippet": "const session = await createBotSession(opts)"
    }
  ],
  "reExports": [
    {
      "file": "packages/services/src/index.ts",
      "line": 5,
      "snippet": "export { createBotSession } from './bots/botsService'"
    }
  ],
  "notes": ["Static analysis only. Dynamic import() and string-based usage not detected."]
}
```

`--list-exports --json`:

```json
{
  "file": "packages/services/src/bots/botsService.ts",
  "exports": [
    { "name": "createBotSession", "kind": "function", "line": 12 },
    { "name": "BotSessionOptions", "kind": "type", "line": 5 }
  ]
}
```

### Scan Range

Default load all workspace source + tests:

- `packages/*/src/**/*.{ts,tsx,mts,cts}`
- `packages/*/test/**/*.{ts,tsx}`
- `apps/*/src/**/*.{ts,tsx,mts,cts}`
- `harness/**/*.{ts,tsx}`

(test has to sweep, otherwise the "test quoted" report will be miscalculated as unused)

`--scope <glob>` Overwrite default range, e.g. `--scope packages/services` Just load the package, and start it a lot faster.

### Key elements for achievement (Key achievement points)ts-morph API)

| Steps                    | API                                                                                                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create Project           | `new Project({ tsConfigFilePath: 'tsconfig.base.json', skipAddingFilesFromTsConfig: true })`                                                                                           |
| Visible Load Source File | `project.addSourceFilesAtPaths(globs)`                                                                                                                                                 |
| \_Other Organiser        | `sourceFile.getExportedDeclarations().get(name)` → `Declaration[]`(The same name multiple loads return multiple times)                                                                 |
| Find Reference           | Get one for every decalation `Identifier`(`getNameNode()` or similar), call `identifier.findReferences()`                                                                              |
| Distinction re-export    | Walk through every reference node, look up to the parent node: in `ExportDeclaration` / `ExportSpecifier` Down, down, down. reExports; Otherwise, references                           |
| Skip decalation itself   | Quoting results will contain decalation position filtered by file+line                                                                                                                 |
| Columns                  | `sourceFile.getExportedDeclarations()` Walking all over Map                                                                                                                            |
| kind extrapolation       | Decalation. `getKindName()`:`FunctionDeclaration` → function,`VariableDeclaration` → const,`TypeAliasDeclaration` → type,`InterfaceDeclaration` → interface,`ClassDeclaration` → class |

### Border processing

| Situation                                       | Behaviour                                     |
| ----------------------------------------------- | --------------------------------------------- |
| `export *`                                      | ✅ getExportedDeclarations Auto-penetrating   |
| `import { foo as bar }` Alias                   | ✅ findReferences Track, lias.                |
| type-only import vs value import                | All found.                                    |
| How much? re-export Chain (a b b c)             | ✅ findReferences Through.                    |
| Reload with the same name (multiple decalation) | Merge all references to decalation, heavy     |
| File does not exist / symbol does not exist     | Exit code 1, stderr to clear error            |
| dynamic `import()` String Path                  | No detection, output notes hint               |
| The command line does not provide symbol        | \_Other Organiser `--list-exports` Let's see. |

### Performance

ts-morph Loads the entire Monorepo approximately 10-30 seconds (fixed cost for one query). Follow-up queries should be added. `--scope` Zoom in to a single package, seconds.

Do not make caches (achieving incomplicated complexity, knip already overwrites "volume" scenes).

### Collaboration with existing tools

Recommended process (writing script comment / `dep:refs --help`):

1. `pnpm knip` ~ Get the unused lists (in seconds)
2. Use for doubtful export `pnpm dep:refs file:name` Look at the specific quotes.
3. Decide to delete / change the caller first

## Failed Mode

- **ts-morph Loading Error Reporting (tsconfig configuration problem)**: exit directly, hit the error as it is, not forced to be wrong
- **findReferences Return empty but decalation found**: Normal condition (zero quotes), click "safe to delete"
- **symbol spelling misspelled**: hint `--list-exports` Lists all the reports of this document for information

## Test

- Manual test main:
  - Run for a known quote, roughly the same as the citation and grep
  - Run for an export reported as unused and should return `References (0)`
  - `--list-exports` Run! `packages/services/src/bots/botsService.ts` The eye is right.
- Non-writing automated tests: scripts rely on the entire monorepo state of compilation, with a higher cost of single measurements than benefits.
