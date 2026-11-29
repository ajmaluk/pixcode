# Conversation Session Decision Answers

Goal: Collect products that have been confirmed case in conclusion. The audit script only identifies `- F09.1 = clear conclusion` Such rows; empty answers will be counted as pending placeholder, will not be considered confirmed.

How to use:

1. Check out the next batch of questions that need priority confirmation from [conversation-session-next-decision-answer-template.md](./conversation-session-next-decision-answer-template.md).
2. Change the corresponding `=` in this document to a clear product conclusion.
3. Run `pnpm audit:conversation-session-coverage`.
4. After passing the audit, write the answers back to the corresponding decision worksheet / catalog / coverage matrix.

## Fill in the rules

- Keep a fixed number for each question; do not change numbers like `F09.1`.
- When there is no product conclusion yet, leave `=` followed by empty.
- If you decide to prune, you still need to write a clear conclusion, for example:`Not covered, reason:...`.
- The conclusion must be able to be converted into stable assertions for UI/network/runtime/file.

## P0-1 Compact fault

Adjudicated and retired (2026-07-05, v4 reconstruction M0 decision clearance). The itemized conclusions of `F09.1-4 / G11.1-4 / G12.1-4` are archived in the "Decision Archive" section of [compact decision worksheet](./conversation-session-compact-decision-worksheet.md); the source catalog / fault catalog / coverage matrix / roadmap have all been written back. The `X.Y =` line is no longer retained in this section to prevent the audit script from counting retired protocol questions as unknown.

## P0-2 Model/API request failure

N01:

- N01.1 =

N02:

- N02.1 =

N03:

- N03.1 =

N04:

- N04.1 =

N06:

- N06.1 =

N07:

- N07.1 =

N08:

- N08.1 =

N09:

- N09.1 =

## P0-3 SSE streaming failure

S01:

- S01.1 =

S02:

- S02.1 =

S03:

- S03.1 =

S04:

- S04.1 =

S05:

- S05.1 =

S06:

- S06.1 =

S07:

- S07.1 =

## P1-1 File system/storage failure

D01:

- D01.1 =

D02:

- D02.1 =

D03:

- D03.1 =

D04:

- D04.1 =

D05:

- D05.1 =

## P1-2 App life cycle/process failure

L01:

- L01.1 =

L02:

- L02.1 =

L03:

- L03.1 =

L04:

- L04.1 =

L05:

- L05.1 =

L06:

- L06.1 =

L07:

- L07.1 =

L08:

- L08.1 =

## P2-1 Workspace / Tool external changes

W01:

- W01.1 =

W02:

- W02.1 =

W03:

- W03.1 =

W04:

- W04.1 =

W05:

- W05.1 =

## P2-2 Cross-session fault isolation

X01:

- X01.1 =

X02:

- X02.1 =

X03:

- X03.1 =
