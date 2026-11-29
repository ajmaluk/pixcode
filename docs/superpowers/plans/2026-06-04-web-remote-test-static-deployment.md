# Web Remote Test Static Deployment Implementation Plan

> Archived: Deployment section superseded by [Relay V2 closing task](../../issues/web-remote-control-relay-v2/07-contract-v1-removal-and-docs.md). References to old steps and migrated infrastructure have been removed and are no longer available as currently published runbooks.

The goal of historical design is to isolate mobile phone static resources by path to prevent new resources from overwriting old versions of the App. Currently V2 uses the OSS version directory to implement this isolation, see [Remote v4 static deployment](../../web-remote-control/remote-v4-static-deployment.md).

The `/remote/__test__` independent test chain will continue to be retained; construction, image push and routing verification are subject to the current static deployment documents. The final behavior of application layer relay pairing, workspace bridge and task recovery is described in [Relay V2](../../web-remote-control/relay-v2-pairing.md).
