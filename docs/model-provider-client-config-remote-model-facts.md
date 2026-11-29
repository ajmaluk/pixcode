# Client Config Remote Model Facts Synchronization (Removed)

> Status: deprecated since the Provider M3 closeout on 2026-08-22.
>
> Current design source of truth: `docs/working-memory/provider-refactor/steps/03-staging-integration.md`.

## Conclusion

`/api/v1/client/configs` is no longer the source of truth for Provider / Model Registry. `builtinProviders`, `providers`, `builtinModels`, and `magic_name` in the old protocol have been deleted from client parsing and synchronization chains; they are no longer written to personal Provider configuration and no longer provide model capability fallback for Runtime, Catalog, or Workspace Snapshot.

Static configuration now has only two explicit paths:

```text
PixCode Built-in Provider Config
    -> Account Provider Config
    -> Personal Provider Config
    -> Effective Provider Config

PixCode Built-in Model Config Rules[]
    + Personal Model Config Rules[]
    -> Effective Model Config Rules[]
    -> applies to Effective Provider Config
    -> Effective Model Config
```

Among them:

- Provider model members, Endpoint, API type, and execution-time visibility are expressed by Provider Config;
- context, max output, modalities, reasoning, and API parameter mappings are expressed by Model Config Rules;
- Account interfaces may still return account-state `models[]` for Built-in account Providers, but do not provide static model capabilities;
- Personal Provider Config takes effect last;
- Specific model reasoning behavior is no longer issued through source special cases or remote regexes, but declared by Built-in / Personal Rules.

## Retained Boundary for `/client/configs`

This interface continues to carry remote product configuration such as products, risk control, force updates, Agent grayscale, and product feature switches. It may continue to provide `offPeak.enable_offpeak_task`, but no longer provides idle-task model members or model capabilities.

The current idle-task chain is:

```text
Models of Built-in Provider `builtin:offpeak-idle-plan`
    + Effective Model Config
    -> creation form and execution-time static model facts

Single idle execution binding
    -> access materials such as Endpoint, JWT, Coding Plan key, and ticket
```

`builtin:offpeak-idle-plan` uses `executionOnly: true` and does not enter ordinary model selection or Provider Settings.
The server still makes final decisions on model allowlists, account eligibility, and request authorization.

## Historical Notes

The old implementation merged remote model facts into local Providers and used `modified` / `deletedModels` to handle user overrides and deletions.
That synchronization, tombstone, and fallback semantics has exited and should not be reintroduced as a compatibility path. When model facts need to be added or adjusted, modify PixCode Built-in Provider Config / PixCode Built-in Model Config Rules, or let users override through Personal Config.
