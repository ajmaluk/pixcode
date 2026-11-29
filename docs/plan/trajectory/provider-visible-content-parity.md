# Provider-visible Content assembly

## Scope

Current round of adjustments PixCode Model visible surface: first round Africa tool-search Long version of trajectories communification, sharing act-don't-rederiveIt's the target branch of autoony appendix, Harness. MCS Description, and EnterPlanMode research/exploration and the wording of the sentence; It's also fixed. request-level The exact text of the user context and the attachment to the text is separated. Agent The content of provider is not in range.

## Constraint

- Do Not Modify PixCode original prompt characters; Can not open message `default`.
- \_Other Organiser `additional`, currently load directly, without model or provider judgement.
- Communication is before action situation.
- Communication, action situation and stability `# Harness` Independent of output style `keepCodingInstructions`; Target assembly only controls independence with this field doing-tasks coding instructions. PixCode There is no corresponding stand-alone section, so... `keepCodingInstructions: false` No one should be cut off. `# Harness` Content.
- Strictly press active output style `# Output Style: <name>\n<prompt>` assembles and does not insert empty lines between the title and the body.
- Context configuration after act-don't-rederive And four paragraphs autony appendix; It continues to be located behind it.
- EnterPlanMode's input schema keep strictly empty objects, only research/exploration The sentence should read `use the Agent tool instead`.
- request-level End of user quotex `IMPORTANT:` Keeps six lead spaces.
- Read reminder body connects to a single line with different attachments in the same text attachment MCS Turn still connects with double lines; Live the same assembly rules that walk with the restume.

## Exact-word Baseline

- Communication uses long-format scripts, which reproduces the original code style sentence, which appears only once.
- act-don't-rederive is the 277 character, with no end.
- Autony appendix is 1354 characters, four paragraphs.
- Use Harness mid-conversation system turn file, no more description message/tool Result in tag injection.
- Text attachment to default cap cut clearly `first 2000 lines`, and suggests that the document should continue to be read as needed.

## Non-target

- Do not adjust beta, product-specific content, Agent This is a combination of provider catalogs or systems block.
- No other dynamic section is added, no running switches or backgrounds are added.

## Receiving and Inspection

Track tool input is limited to its own fixture, recording JSONL and model-io; The output is extrapolated from these inputs and does not reproduce the control requests for external products. The protocol format converts to keep the real provider field.

- Unit tests to verify exact word, single appearance and relative order.
- Unit test overwrite active output style and `keepCodingInstructions: false`, confirm stability `# Harness`This post is part of our special coverage Syria Protests 2011.
- Unit Test Validation output-style There is only one line change between the title and the text.
- Runtime Test Validation First Round Final provider-visible ReQuest, not just check the middle section.
- Attachment and resume tests verify the change of attachment lines, the change of rows between different attachments, the cut-off case and the restoration of consistency.
- `prompt-trajectory` Run complete with mock program runtime/proxy/derive Link and cover. MCS, memory, request-level Contact with attachments; After generating a trajectory, click the range of this section to exact-word Baseline verification.
