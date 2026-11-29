# Mention Node Tokens

> ** Current status**: Enter node to share these token with V4 conversion user messages.

`packages/ui/src/styles.css` Adds a set of themes dedicated to the introduction node token:

- `--color-file-node`
- `--color-file-node-hover`
- `--color-file-node-foreground`
- `--color-skill-node`
- `--color-skill-node-hover`
- `--color-skill-node-foreground`
- `--color-command-node`
- `--color-command-node-hover`
- `--color-command-node-foreground`

Purpose:

- Aligns the text node in the prompt input box and `UserPrompt` Recurring Styles in
- Allow PixCode Light / PixCode Dark adjusts the node colours separately; Default light / dark only retained as fallback token base
- Avoid writing death in the components. `sky/violet/primary` Tailwind Atom Colour
- (a) mention node is a structured visual label, not a clickable control; Use input box and message echoes `cursor-default`
- The icons of the code mention node remain stable: `/goal` Use target, `/compact` Use scroll-text, Normal/ Customised slash command `square-slash` Colors still go.

## V4 UserPrompt echo rules

V4 conversion `userInput.text` Keep Send Agent The original display floor will press the old version. `UserMessage` . The semantic is converted to a structured label, which does not allow the internal path or session id to be exposed directly to the user bubble:

- `[$skill](.../SKILL.md)` and the legacy format `$skill`: wand icon + readable skill name, hiding the `SKILL.md` path.
- `[# Title](#sess_xxx)` and bare `#sess_xxx`: dialogue icon + title or session id; The session id of the markdown target does not repeat the display.
- `[Filename](path)`Link to directory: Displays the physical icon + label by file/director type, hides the markdown destinies.
- `@subagent`: Bot icon + subagent name.
- `/goal`,`/compact` With other slash commands: use Goal, ScrollText, SquareSlash icons.
- Sending portal has been identified as the beginning of the Goal control command `/goal` / `/target` In read-only user bubbles, it's not here. `/` It's... `goal` / `target` (a) A reference label; Enter the original slash code synonym that continues in the box.

`/goal` Still bound by the V4 command indent: omitted in the commd tab only if the portal is identified as a goal control command `/`; When you carry an ordinary attachment or hide the context and you degrade to a normal prompt, you must keep the original text and not rely solely on the prefixed semantics of the text. Copy and line edit continue to use original `userInput.text`, mention labels only affect read-only displays.

Code entry:

- Theme variable definition: `packages/ui/src/styles.css`
- Re-use the memention style: `packages/ui/src/mentions/mentionChip.ts`
- Command node icon and input node: `packages/ui/src/mentions/nodes/PromptMentionNode.ts`
- V4 user message echoes: `packages/ui/src/v4/ConversationRowView.tsx`

If you want to change the node colour, change the token first, not change the atomic class directly in the component.
