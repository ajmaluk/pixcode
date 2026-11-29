# Visualize reply quote format

## Output convention

When the Visualize skill requires a new or updated view, it will occupy an exclusive line of output in the final reply of this round.
`::visualize` adds a JSON object, using the absolute path in the session output directory provided by the executor:

```text
::visualize{"path":"/absolute/session-dir/demo.html"}
::visualize{"path":"/absolute/session-dir/demo.html","mode":"wide"}
```

- Preserve two ASCII colons; do not generate Unicode private area markers and do not omit naked `visualize`.
- JSON contains only `path`, optional `title` and optional `mode: "wide"`.
- Quotes in the actual reply are not enclosed in backticks, code blocks, or progress messages.
- File names, HTML snippets, output directories, and completion requirements inherit existing Gen UI contracts.

## Reasons and compatibility

The model may be missing or miswriting the Unicode private delimiter, preventing the output from being recognized as an interactive view reference.
New replies uniformly use visible ASCII command prefixes to avoid generating references that rely on invisible delimiters.

The parser continues to accept existing Unicode JSON references and the `::visualize{path="..."}` parameter format,
Historical messages are not migrated, and paths, parameters, code area exclusions, or message completion thresholds are not relaxed.
This time, only the output guidance of the skill is adjusted; the existing support ranges of desktop, remote workspace, and Web/mobile phones remain unchanged.

## verify

- Extract the normal and wide mode examples from the skill, replace the placeholder paths and pass them to the existing reference parser, and confirm that the UI reference is generated.
- Run `packages/ui/src/gen-ui/domain/references.test.ts`, covering JSON, historical formats,
  Streaming completion thresholds, code samples, and illegal parameters.
- Check that the skill no longer contains Unicode private area separators or requires new replies to use Unicode guidelines.
