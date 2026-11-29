# Queued Prompt Panel Blur Style

## Background

Queue panel is above the command and pass `-mb-7 pb-7` Creates a cover interface with the input box. Use old styles `shadow-xl/5` Strengthens the layer, but under dark themes it makes the queue panel and input box look like two separate cards.

## Objective

- The queue panel no longer uses shadows to create layers.
- Queue Panel Save `rounded-t-2xl` (a) Link to existing coverage; v4 From the old warehouse queue panel when moving `bg-surface backdrop-blur-md`, leaves the panel background with a blurry layer but no longer dependent on shadows.
- Do not modify other bottom panels, such as composer, mission, selection, quota, error banner.

## Compatibility constraints

- The desktop and cell phone webends use the same queue panel style.
- The dark/light theme continues to use semantic surface token, without adding a hard-coding colour.
- Do not change the sorting, immediate sending, editing, deleting logic of the given program.
