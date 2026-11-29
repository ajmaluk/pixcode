# Web Remote v3 Design for parallel deployment of static resources

> Archived: deployed [Relay V2 Stop Tasks](../../issues/web-remote-control-relay-v2/07-contract-v1-removal-and-docs.md) Replaced. The old steps and the removed reference to infrastructure have been removed and cannot be published as an operating manual.

The historical design aims to isolate static mobile phone resources by path and prevent new resources from covering old versions of App. Current V2 to OSS The version of the directory is isolated, see [Remote v4 Static deployment](../../web-remote-control/remote-v4-static-deployment.md).

`/remote/__test__` (a) The independent testing chain continues to be maintained; Build, mirror delivery and route validation are based on the current static deployment document. Apply Layer Relay Match, Workspace Bridge, and final behavior for mission recovery [Relay V2](../../web-remote-control/relay-v2-pairing.md).
