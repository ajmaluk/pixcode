# SSH Production interfaces for product sharing failed intermittently

Status: needs-triage

## Confirmed Operating Facts

Operational baseline `54ece08f23f79ae54aea1f51e0d941497d627392`, same-code project construction, using a valid validated account number. Desktop by official SSH Connect to Source Generate `report.html`, the file contains test marks; Release through product UI confirmation.

- `r3-server-20260924090435267-55e0c4` Successfully published, public previews and downloads of documents are asserted.
- `r3-server-20260924091406992-dde620`,`r3-server-20260924091613035-7dbace` Independence failed, the product was uploaded and stopped at the checking phase.
- `r3-server-20260924093538609-e2bdb1` Once again, this indicates that it is not a consistently unavailable account number or a missing remote file.
- `r3-server-20260924094553403-374a70` Again failed. Node, exclusive to Source Core HTTP Diagnosis only reads and records production. `POST /api/v1/shares/preparations/<id>/confirm` returns**HTTP 503**, response type JSON. Request ID: `20260924094737fb81e1d45bbdf211785c`, responding to observation time `2026-09-24 09:48:07.717 UTC`.

HTTP See you at the evidence. [Security field records](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/share-http-observation2.jsonl); I'll see you at the stage of two failed independences. [First time.](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/share-final-1.json), [Second](../../../packages/desktop/.e2e-artifacts/remote-stability-20260924/share-final-2.json). (a) Observe that no request or response has been modified, no depositary header or text has been saved; The observation process is recovered with the use of an example container.

## Border and residual investigations

We have confirmed that this failure has a real service 503, which cannot be classified as WDIO Waiting for time overruns cannot be concealed by automatic retrying. The back root cause of 503 has not yet been identified and requires a request for ID to check shared services or upstream logs. The first two checks failed and the earlier uploading failed. HTTP State, cannot directly assert all of the same cause. The interface shows only the failure phase and " service-end failure to return searchable details ", with no requested ID; Errors are still to be checked for diagnosticity.

The test has been changed to wait for both success and a clear failure, with immediate failure recording stages, scripts and time-consuming; Success still requires downloading byte reconciliations. Two check-ups failed about 12.5 seconds each, avoiding the old logic of unconditional emptiness of 120 seconds. No changes to business or service-end codes.

Revert entrance: build deployment catalogues in independent production for `R3_BUILD_ENV=production R3_LIVE_HOME=<Account informationHOME>` Run `node harness/remote/run-queue.mjs share`. Retain each independent result and not only consolidate the successful rounds.
