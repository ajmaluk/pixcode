# Channel reply tool entrance

Keep the `ReplyToChannel` implementation and expose the import path. The default registration, Host default sending wiring and model calling prompt are only annotated and disabled, and the permissions, protocols and sending implementation remain unchanged; subsequent plug-ins have not yet been implemented. The contract only references the original ToolEntry and the shared input and result schemas.

- Bind the user input with the parentID of the assistant to which the actual tool is called, and do not obtain authorization for subsequent queued messages.
- Sending is performed by the existing Host port; the tool does not create a new channel connection and does not copy task bindings.
- Continue to retain the deferred classification, non-read-only and non-concurrency security attributes; cancellation, parameter verification and permission semantics remain unchanged.
- Clarification that the result does not mean it was sent; resuming or retrying does not constitute user authorization.

The runtime regression is located in `tests/reply-to-channel.test.ts`.
