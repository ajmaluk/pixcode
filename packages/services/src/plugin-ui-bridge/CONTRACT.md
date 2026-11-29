# plugin-ui-bridge

The Host service is the bridge between the UI and the Agent MCP; the UI is used through `IPluginUiBridgeService` and does not read HTML or connection configuration directly.

- prepare first obtains the source-bound running credentials from the Agent, and then merges resource reading and Main registration according to runtimeId/token/generation/resourceUri; it cannot be merged only according to the scope submitted by the renderer. The connection generation is checked by the Agent before and after resource reading.
- The upper limit of HTML is 16 MiB, mimeType only accepts text/html; profile=mcp-app or text/html; if it exceeds the limit, it will be rejected without truncation. HTML goes to Main via Host, and Renderer only gets the handle.
- The host reads provider/profile.id from the trusted account warehouse and hashes it into accountContext without passing the token. Account configuration changes will immediately expire the in-transit open and close the old instance; refresh of tokens for the same account will not trigger generation replacement. user_info updates conservatively revalidate instances.
- validate/close/recycle transparently transmits the complete instance credentials; recycle is only successful when the Agent confirms that there is no approval/call pin. The call ownership, permissions, cancellation and final state are solely owned by the Agent, and the Host does not cache execution results or replay tools.
- resources/read returns MCP contents unchanged, with a total decoded size limit of 8 MiB; the agent also checks the MIME whitelist. No clipping of content, no model summarization.
- Only local workspace Agent is supported; remote maintenance does not support existing/normal MCP card fallback. Reuse Host attachment, workspace identity, and session lease without creating a new remote host.

- Sampling is only transparently transmitted to the existing target workspace Agent, and does not create/resume execution, cache results or replay; timeout/failure cancels the original operationId. Return official base sampling results in strict schema.

Sampling uses an independent `IPluginUiSamplingService` descriptor to transparently transmit requests and cancellations, and does not expand the resource bridge method set; no capability is declared when Web/remote is not injected.
