# Session Stop source diagnosis

Todo103 G13-B; Source `8e3e10df4d`,`ee30f2ad33`.

## Contracts

- Composer Stop button tag `button` Esc tag for the current focus on Pane `escape`.
- Continue existing `canStop`, bullet window / consumed Esc, read-only Pane and front desk to perform ID protection without adding stop access and without changing command protocols.
- Orders and unstoppable orders, and skip both paths. `logger.lifecycle.info`; Sending failed to go `logger.lifecycle.warn`. Normal `logger.info` Disable in production construction and cannot bear the cause of the wrongful loss.
- Record source only, Session ID and already existing front desk execute ID without recording a hint, model document or message body. Discontinues the operation once and does not print the flow event.
- Log indicates "attempt to issue an order", not Agent Accepted or terminated; The final state is still the same as the original order. ACK / Session The projector is responsible.

```text
Stop button / unconsumed Esc
             |
             v
Existing Pane / canStop protection
   ├─ Cannot be stopped -> skip logs and do not issue commands
   └─ Can be stopped -> source log -> original stop command (original execution ID)
                               └─ Sending failure -> life cycle warning
```

## Authentication

1. The real mount of SessionPane, click on Compoper, returns: commands still carry the execution ID in the projection and records the button source.
2. It can't stop. Session: No stop command, no sskiped source.
3. Logger Production Branch Test: lifecycle forwards via desktop bridge, common info not forwarded; No desktop bridge is thrown wrong.
4. Both Stop / Queue E2E (a) Retain, and repeat when final integration takes place; This entry does not change the route and state semantics of the desktop continuous or mobile phone.
