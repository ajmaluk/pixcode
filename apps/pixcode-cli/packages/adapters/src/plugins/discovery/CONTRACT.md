# Plug-in discovery

Responsible for identity and field verification of plug-in manifest. Plug-in discovery at startup and MCP configuration loading both call the same parsing function, and the same manifest has the same choices in both places; MCP file monitoring does not have plug-in parsing rules. File reading and diagnosis are called back to the caller. The candidate priority and start and stop are still determined by the caller configuration.
