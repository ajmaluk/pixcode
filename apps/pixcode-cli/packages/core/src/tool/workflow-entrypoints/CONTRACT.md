# Workflow tool entrance

Register existing tool entries for `AmendWorkflow`, `ListModels` and `FillWorkflowHole`. Keep the handler file and public import path, and continue to register the original ToolEntry with the same registry.

- All three entrances retain the deferred classification; whether exposure, packaging access and permissions are still determined by the existing public tool chain.
- `ListModels` only reads the current host directory and does not switch session models; when the directory port is missing, the result of missing existing capabilities is returned.
- `AmendWorkflow` inherits the precursor analysis, skill check and approval chain; execution only goes through the existing workflow port and does not create a second running state.
- `FillWorkflowHole` continues to use the blank parsing, skill checking, approval and filling ports; it does not start a new workflow and does not change the calling session ownership.
- input/output schema, timeout, cancellation and result budget are still from the original entry; the contract does not copy these configurations and does not directly execute the handler.
- Shared workflow helper functions and executors still belong to the existing CLI module, and this registration does not change their ownership.

The strategy accurately covers the three handler files, this contract directory and the contract test directory, and does not include the entire handlers directory into this module.
