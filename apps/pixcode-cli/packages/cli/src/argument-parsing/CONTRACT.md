# CLI parameter parsing

Register parameter parsing boundaries for existing `arguments.ts`. Keep the original import path, and the contract directory only describes the interface and does not create another set of parsers.

- `parseGlobalArgs` strictly parses global options, and unknown options still report errors; business verification of mode values ​​continues to be the responsibility of the caller.
- `extractDisallowedToolsArgs` extracts and normalizes tool disabling rules, returning the remaining arguments without modifying the caller array.
- `isProtocolServerInvocation` only determines the protocol service entry, without starting the process or modifying the configuration.
- This module does not hold session, provider or tool registration status, and does not change the startup strategy of prompt, TUI, and resume.

The policy accurately covers `arguments.ts`, this contract directory and the contract test directory; other CLI entries still maintain their original ownership.
