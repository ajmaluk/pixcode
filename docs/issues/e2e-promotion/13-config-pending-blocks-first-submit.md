# Configure Requesting Pending Block the start of a normal chat

Status: needs-triage

2026-10-17 Batch E2E Recording during transfer. It's only for this round. E2E, business code not modified.

- Return:[SCB01/02](../../../packages/desktop/test/e2e/conversation-session/runtime/manual-review/pending/conversation-session-config-independent-startup.test.ts). Configure gateways to keep pending, customizing Provider Regular response; Ordinary initials should be done independently, without waiting for configuration requests to be timed out.
- Operation evidence:`packages/desktop/.e2e-artifacts/pending-promotion-repair-closeout-final-1-3-20261016-02001f1247/`. Enter to session bound to 14,703 ms, 15,419 ms for user information and 16,070 ms for real models; Configure the number of responses to always 0.
- Host log for same round: `getDynamicWorkflowClientConfig` returns after 15,030.8 ms; `readWorkspacePresentation` 15,152.4 ms; First `sendConversationCommandV4` 15,364.0 ms. It is not possible to hide this dependency by raising the threshold by 15 seconds.
- Static path:[pixcodeAgentService](../../../packages/services/src/pixcode-agent/pixcodeAgentService.ts) \_Other Organiser `resolveDynamicWorkflowSessionFlags`♪ the latter waits ♪ `resolveDynamicWorkflowGate` Reads the service-end configuration. This path is consistent with the waiting period at the time of operation; Whether it should be changed to non-block initialization requires operational programme confirmation.

```mermaid
sequenceDiagram
    participant UI as Composer
    participant Host as Host session initialization
    participant Config as configure gateway
    participant Model as model Provider
    UI->>Host: first release
    Host->>Config: Waiting for Dynamic Workflow configuration
    Note over Host,Config: Configuration pending, timeout after about 15 seconds
    Config-->>Host: Return after timeout
    Host-->>UI: Bind session
    Host->>Model: Make a model request
```

(a) Receiving and inspection: when the configuration is still pinging, regular start-up, re-issuance and resumption of post-recovery dispatch is complete; Configure tool visibility to maintain existing contracts. Original time threshold and zero configuration response asserted retention.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-906-pending-20261019` The initial release took 15,825 ms, more than the original 15,000 ms assertion. Host Log `getDynamicWorkflowClientConfig` Time-consuming 15,032.0 ms, `readWorkspacePresentation` 14,903.3 ms,`sendConversationCommandV4` 15,088.9 ms. The configuration response is still not reached, is consistent with the existing waiting chain and does not increase the time-out threshold.
