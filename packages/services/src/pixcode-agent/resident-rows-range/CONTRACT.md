# remote-resident-rows-range

When browsing the project task list on a mobile phone, use `rowsRange`'s `residency: "resident-only"` to preload the latest page of the session. This module is the execution end capability confirmation on the Host side: `runtime/capabilities` declares `residentRowsRange: true` before forwarding.

Invariants:

- Read-only: Only reads sessions that are already in memory, does not launch the workspace CLI, does not cold restore, and does not rebuild the projection.
- The old CLI does not recognize `residency`, and will strip the parameters and cold restore it; when the capability is not declared or the query fails, it will be treated as not supported, and the Host will return `proto.sessionNotResident`.
- Capability results are cached by client; if the query fails, it will not be cached and will be reconfirmed next time.
