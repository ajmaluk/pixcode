# Bot binding command guide

## Background

The interface is displayed only after the user generates binding codes in the Bot settings `/bind <code>` and copy the icon. The current hint does not make it clear that "this command needs to be sent to the robot", and it is easy for the user to assume that the copying is complete by binding.

## Objective

- The binding command panel must display clear guidance before the command: copy the following command and send it to the robot for private chat.
- The copy button file uses " Copy binding commands " to reduce the ambiguity of seeing icons only.
- Copy success toast continues to give next step: open the robot private chat, paste and send the command.
- The logic of binding, updating and countdown remains unchanged.

## UI Rules

- Use existing `DetailPanel` , no new float or embedded card is added.
- Command Body Continues to Use `font-mono` and `bg-surface`, maintain the technical attributes of replicable content.
- Guides the script `text-ui-base leading-5 text-foreground-subtle`, appropriate for the English line change and cell phone width.
- The operational steps only provide a supplementary reminder and do not introduce a new business state.

## Documentation

- Title: Tie command
- Guide: Copy the binding command below and send it to the robot for private chat.
- Copy button: Copy binding command
- Copy successful: The binding command has been copied. Please open the robot for private chat, paste and send.
