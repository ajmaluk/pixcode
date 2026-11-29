# CLI subagent configuration

Pure parsing module, independent CLI loader injects text and disabled status; Host ready snapshot is used directly without repeated parsing. Parsing preserves sources, namespaces and diagnostics. Fallback only provides empty dynamic configuration and cannot read disk or restore old templates.

Initialization and per-round read timing continue to be the responsibility of the bootstrap owner; this module does not own caches, subsessions, or side effects.
