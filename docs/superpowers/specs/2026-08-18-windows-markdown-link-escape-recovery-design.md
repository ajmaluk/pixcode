# Windows path markdown link conversion design

Date: 2026-08-18 Status: Design – Implementation Impact: `packages/ui/src/lib/windowsFileLinkEscapeRemarkPlugin.ts`(new), `packages/ui/src/components/ai-elements/message.tsx`(mount remark plugin). Opens the link without changing the file, rehype without rewriting, and does not change the Citation plugin.

## Background

The same "failure" log, except for Helper. DPI Gateway intercept (rehabilitated on the producer side) and second user visible failure: PowerShell modeled and PowerShell's bottom cut was successfully dropped

```text
C:\Users\dev\.pixcode\workspace\default\screenshot.png   518252 bytes
```

But the previews in the session area are not open. `file.stat` / `file.readMediaPreview` Report! ENOENT, the actual request is

```text
C:/Users/dev.pixcode/workspace/default/screenshot.png
```

`\.pixcode` It's become... `.pixcode` - There's a back slash missing.

## Gene.

CommonMark specifies the reverse slash in the link target** only ASCII Entry into force of points**: `\X` Center X is the point output X itself when it is marked, otherwise the backslash is retained as it is. Windows Paths cuts across these two categories:

```text
Source code [screenshot.png](C:\Users\dev\.pixcode\workspace\default\screenshot.png)
                          ↑U    ↑z   ↑.      ↑w        ↑d       ↑s
                          Stay, stay, eat, stay, stay, stay
mdast  url = C:\Users\dev.pixcode\workspace\default\screenshot.png
```

Measured (`remark-parse`) Confirm: Only `\.` This place collapsed and the rest of the back slash survived.

The loss occurred during the **mdast resolution phase**. Existing `rewriteLocalFileMarkdownTargetsRehypePlugin` Run in rehype phase, get it. `node.properties.href` It's already a missing string. It's put. `\` Replace `/` Just changed the wrong path to a different one. There's no way to reverse it.

This is ** stage mismatch at the design level**, not the realization bug of the rehype plugin: no rehype plugin can see the original text. The restoration must be advanced to the remark phase, there. `node.position` Still points to the original VFile.

## Objective

1. Windows absolute path for model output (disk between UNC) Links/photos, `node.url` Revert as received.
2. Restatement must** be verifiable**: only "reverse the original Common Mark rule exactly equals `node.url` It's just a replacement, otherwise the status quo will be maintained. I'd rather not fix it, I can't fix it.
3. Without prejudice to non-Windows path, without prejudice `http(s)`, without prejudice to the relative path and status.

## Non-target

- Do not change the side output of the model (to make the model transpose itself to the incoherence of the backslash and the historical news is already in the library).
- No rehype, it's right. URL Keep working as usual.
- Do not process `<...>` Pointy parenthesis forms and links to a Title: these two do not appear in this scene, do not return to the same, keep fail closed.

## Design

### Phase

```text
markdown source text
    │
    ├─ remark-parse ───────────► mdast (at this time destination has been reversed and the location information is still there)
    │
    ├─ ✦ windowsFileLinkEscapeRemarkPlugin ← New, restore node.url here
    │
    ├─ Other remark plugins (GFM / citation)
    │
    ├─ mdast → hast
    │
    ├─ rewriteLocalFileMarkdownTargetsRehypePlugin (existing, formatted into /C:/… for security layer release)
    │
    └─ rehype-harden → rendering
```

### Restore algorithm

For each of them. `link` / `image` / `definition` Node:

1. Door-barrel: `node.url` It has to be like... `X:\…` / `X:/…`(disc) or by individual `\` Start (%1)UNC). All the rest of you skip, normal. URL Do not enter the rewrite face of this plugin.

UNC Request only ** single ** lead inverse slash: in source code `\\host` Medium `\\` It's a point-to-point conversion, and there's only one backslash left after the resolution.[log](\build01\share.logs\run.txt)`→`\build01\share.logs\run.txt`). I'm asking for two, but I'm going to need them back. UNC All of it.
2. `node.title`Non-empty skips (do not parse title syntax).
3. Use it.`node.position` It's... start/end If you want to cut out the entire paragraph from the VFile, use the node form for the description:

- `link` / `image`: `[label](dest)` / `![alt](dest)`, require it to end with `)`, and take the segment after the last `](` up to the closing `)`. Windows paths do not contain `](`, so "take the last one" is safe within the gate, and square brackets inside label/alt will not skew the slice.
- `definition`:`[ref]: dest`Take it. `]:` After the clip. Quoted Link URL By definition, the same loss is equally valid on this path.

4. Pointy parenthesis form (%2)`<…>`) Skip.
5. ** Validation**: `unescapeCommonMarkPunctuation(raw) === node.url` It's just that the slices are right and it's true, right now. `node.url = raw`; Otherwise, it will remain unchanged.

The inverse rules are consistent with CommonMark:

```text
\ followed by ASCII punctuation (! " # $ % & ' ( ) * + , - . / : ; < = > ? @ [ \ ] ^ _ ` { | } ~)
  → remove backslash
In other cases → leave as is
```

Step 5 is the safety valve for the design as a whole: the slice is wrong, the original text is quoted by the entity(s)`&amp;` Or any syntax that we didn't expect would result in equations not being established, thus giving up the original rather than writing the wrong path.

### Mount

`message.tsx` Lee. `messageRemarkPlugins` For the time being only `renderPixCodeFileCitations && workspacePath` It's only available when it's obvious, or it's passed. `undefined` (go Straamdown default). This plugin must become effective without qualification\*\* and therefore be always made available in a visible manner `defaultRemarkPlugins + windowsFileLinkEscapeRemarkPlugin`, cation plugins are still added to the original condition. Visible penetration of default plugins is an already agreed agreement (see the existing note here: the absence of default plugins degrades the table).

## Impacts and risks

- ** Multiplatform**: door-to-door recognition only UNC Form, macOS/Linux The model doesn't produce this. URL, the plugin will judge them in a positive manner.
- ** Performance**: Slicing is only done when the door is closed, with a very low hit rate in normal conversations.
- ** Scrap**: check the bottom of the 5-step equation; Can't give up immediately.
- **Historical news**: Restatement occurs during retrofitting, and the re-advertising of historical news becomes effective without the need for data migration.

## Receiving and Inspection

1. Add a single measuring cover: `\.pixcode` Revert, image node, UNC Pre-guide inverse slash collapse, quote definition, do not have to be moved, non-Windows URL Keeps the original value when you are not moving, skipping with a bitle, skipping in sharp brackets, verifying that you are not passing (entity reference).
2. `pnpm exec vitest run packages/ui/test/windowsFileLinkEscapeRemarkPlugin.test.ts` pass, and message.tsx Reliance on 11 existing test files is green.
3. End-to-end: in session `[x](C:\Users\dev\.pixcode\...\screenshot.png)`Preview can be opened.
