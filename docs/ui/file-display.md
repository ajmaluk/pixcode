# File Display Tool

It's new. `packages/ui/src/lib/fileDisplay.tsx` to format the file path into a single display session.

Default behaviour:

- Show file icon
- Show only main filenames

Optional capacity:

- Import `basePath` Secondary directory text for the back output relative path
- Pass. `showIcon` / `showFilePath` Controls whether icons and paths are shown
- Pass. `FileDisplayInline` Reuse directly in React component
- Pass. `createFileDisplayDom` In Lexical / Native DOM Re-use in scene

Example:

```ts
resolveFileDisplayDescriptor("/Users/dev/Projects/element-web/apps/web/src/Avatar.ts", {
  basePath: "/Users/dev/Projects/element-web",
});
```

Output syntax:

- file-icon: `typescript`
- file-name: `Avatar.ts`
- file-path: `apps/web/src/`

Current `PromptMentionNode` This tool has been cut and is shown by default as " Icon + filename ".

## Office File Icon

- `.doc`,`.docx` Unified Map to `word.svg`,`.xlsx` Map to `table.svg`,`.pptx` Map to `powerpoint.svg`.
- Office Extension is not a match to the material file name, and must be passed `EXTENSION_ICON_ALIASES` Maintains the map, which does not allow direct use of the extension encoded resource path.
- Desktop and Web must be separated `public/material-icons` Bringing the same icon file to ensure local `file://` Normal Web and cell phones. `/remote` It's all through the existing ones. `BASE_URL` Rules loaded.
- icon only expresses the file type and does not change the ability boundaries of the Office file to preview, edit or remotely workspace.
