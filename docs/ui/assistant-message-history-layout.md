# Assistant Message History Layout

> ** Historical status**: this record is before V4 migration `ChatMessage` It's... DOM The programme is not the current norm of achievement. Current contents by `packages/ui/src/v4/ConversationTurnGroup.tsx` and `packages/ui/src/v4/ConversationRowView.tsx` Press programme rows/render Units render.

## Objective

Adjust ansistant message DOM Structure, make the same article. `.is-assistant` It allows for a stable internal distinction between "historic clips" and "latest clips" to facilitate the layering of styles and behaviours.

## Historical structure

- `packages/ui/src/ChatMessage.tsx`
  - `.is-assistant` Still the root container for single asist messages
  - Task running, all segments are packaged `.history-message`
  - After the task, the last normal text response `content part` Only then can you move from history to `.latest-message`
  - `.history-message` Use Now `Collapsible` Load
  - The historical area of the current cycle is mandatory and uncollectible. The file is: `Working for ...`
  - The history section is automatically closed and manually active after the current round. The file is: `Worked for ...`
  - The last ordinary text that has been upgraded responds as the latest clip, hung on `.history-message` Back.
  - `MessageChangeSummaryPanel` Keep hanging at the end of the asistant container, no access. `.history-message`

## DOM Semantic

```html
<div class="is-assistant">
  <div class="history-message">
    <button>Worked for 1m 18s ></button>
    <div>...</div>
  </div>
  <div class="latest-message">latest part</div>
  <div>change summary</div>
</div>
```

## Constraints

- `.history-message` Rendering only when history clips exist
- Single segment astronomer message remains as it is and does not create additional empty containers
- `latest-message` Only load normal asistent text responses, without thought or tool block
- `change summary` Still belongs to the current ansistant message, but semantically independent history/latest Layer
- Use natural unit spacing by language for working hours: English numbers closely with units (if `Worked for 7m 30s`), maintain spaces between Chinese numbers and units (e. g. `Already working 7 point 30 Second`); Separated by one space between multiple long-time segments
