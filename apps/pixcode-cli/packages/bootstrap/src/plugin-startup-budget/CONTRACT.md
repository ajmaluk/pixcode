# Plug-in startup budget

This module is the budget state implementation of the process plug-in preparation owner and does not create a second plug-in cache or persistent state. The entry `createPluginStartupBudget` only receives the timeout length and cancellation callback. `resolvePlugins` wraps seed and discovery, returning complete results or empty plugin results with stable diagnostics.

Concurrent calls share the deadline; the timer is released after all batches are completed. After any batch times out, degraded remains until the process is released, and subsequent calls will not execute the resolve callback. Late results and rejections are observed, but the plugin cannot be re-enabled. dispose rejects outstanding waits and clears the timer.

The budget is a soft upper limit when the event loop is schedulable, and system kernel IO cannot be terminated; the transaction closure of directory replacement/rollback is the responsibility of the original seed owner. The caller's onTimeout must cancel subsequent IO and safely post the prompt.

See bootstrap/tests/bundled-plugins-resilience.test.ts for regressions; see docs/workspace-capability-discovery-cache.md for product conventions.
