# Model Provider Context Window Badge

The list of models for the model supplier setting page shows the context window capacity on the right side of the model ID input box.

## Presentation rules

- Use compact token capacity format: < English > `128K`,`200K`,`1M`,`1.5M`, Chinese `12.8Ten thousand`,`20Ten thousand`,`100Ten thousand`,`150Ten thousand`.
- Token capacity format following localization of locale; English `K` / `M` / `B`In Chinese `Ten thousand` / `100 million`.
- `[1m]` The suffix model follows the running-time rule and enforces the context window of 1,000,000, with the display unit still following the locale.
- Full meaning exposed by accessible tab `Context window:{value}` / `Context window: {value}`.

## Layout rules

- The capacity bill is kept inside the model ID input box to avoid adding a list column width.
- Sets a fixed space on the right side of the input box, and the long model ID still shrinks from the input frame itself.
- Use semantics token: `bg-surface`,`border-border`,`text-foreground-subtle`, compatible with light and dark themes.
