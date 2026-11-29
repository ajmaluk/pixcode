/**
 * Format registry (src/adapters/parsers.ts, ui/viewers/registry.ts) has one line for each format, with the line ending `// kind:<format>`;
 * Only the format lines declared by the plugin are kept, unmarked lines are left as is.
 *
 * Press /\r?\n/ to break lines: .gitattributes does not constrain .ts line breaks, and when Windows checks out CRLF, \r remains at the end of the line.
 * `$` anchored tag matching will all fail, single format plug-ins (such as Word) will hit all renderers, parsers and their dependencies.
 */
export function keepKindLines(source, kinds) {
  return source
    .split(/\r?\n/)
    .filter((line) => {
      const kind = / \/\/ kind:(\w+)$/.exec(line)?.[1];
      return !kind || kinds.includes(kind);
    })
    .join("\n");
}
