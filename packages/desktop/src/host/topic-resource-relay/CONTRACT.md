# Window topic resource forwarding

Register existing Host connections; resource reading, verification, cancellation and release continue to be delegated to the services channel.

- Each verification analyzes the current logical session and confirms that the service comes from the same physical connection; the same path does not constitute authorization.
- Use the existing channel for verification before and after reading; reject when offline, change connection or lack of Bot service, and do not use expired authorization to protect the bottom line.
- `reply` is not connected by default, and the delivery of the final reply of ordinary Bot does not go through this entrance.
- Host-injected parsing functions are the only source of connection state; this module does not cache connection or session identities.
