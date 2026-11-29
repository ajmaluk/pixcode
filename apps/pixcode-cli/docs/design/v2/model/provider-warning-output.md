# Provider warning output policy

## background

Headless `--prompt`'s stdout is the model answer consumed by the user or script, and stderr should only carry errors that PixCode itself can interpret and act on. Compatibility warnings for Node runtime, provider SDK, and AI SDK are dependency layer diagnostics: they can go into controlled debug logs or test assertions, but should not directly pollute the normal `--prompt` output.

## Output contract

- On normal success, `--prompt` only outputs the final answer or `--json` payload to stdout.
- Ordinary stderr retains local errors, provider business errors, cancellation, permission denial and verbose stack information after PixCode formatting.
- Known and inoperable dependency layer warnings are uniformly filtered at the CLI entry, including Node TLS environment warnings, Node/loader known warnings, and AI SDK Anthropic compatible thinking budget warnings.
- Filtering must be an exact match or a narrow match, and cannot swallow unknown stderr, provider error text, permission prompts, or user command output.
- can be avoided from the source warning of model/provider option, priority is given to completing it in the capability strategy. For example Anthropic compatible thinking mode Must be explicitly declared `budgetTokens`,avoid AI SDK Use implicit defaults.

## Test coverage

- CLI warning interceptor overrides Node TLS warning and AI SDK Anthropic thinking budget warning, and proves that unknown stderr is left intact.
- The capability/default policy of Anthropic compatible thinking toggle overrides `budgetTokens` to ensure that GLM/DeepSeek Anthropic compatibility mode does not rely on the AI ​​SDK implicit default budget.
