# Production of unconditional exposure model trail testing, Store

Status: needs-triage

2026-10-20, staging `52cd1bc1d3` It's... SPR01 Production CDP Playback confirmed. Do not change business as required by the user.

- Production of renderer `NODE_ENV=production`,`VITE_PIXCODE_E2E_STORE_BRIDGE=0`, coverage=0 build; The product environment is test, and E2E Bridge switch separated.
- Read-only on running CDP Query still returns `__pixcodeModelTrajectoryStoreE2E`. SPR01 Zero Store Bridge pre-claim failed, 136 rotations or stack checks were not performed and memory releases could not be claimed to have failed.
- GEN:[modelTrajectoryStore.ts](../../../packages/ui/src/store/modelTrajectoryStore.ts) Check only whether window exists, directly register variable global stock; Existing Not Used `shouldExposeE2EStoreBridge()` The door is closed. Other Session/Tab Store has been closed for registration.
- Evidence:`packages/desktop/.e2e-artifacts/pending-resume-20261019-52cd1bc1d3/retention-production-bridge-proof.json` and `retention-formal-52cd/test.log`. The earliest independent App has been completed by resolution because the test stage lacked root dependence Yauzl has not been started; It is not evidence of this business issue.
- The test also corrected the pre-claim when it failed. CDP Connection clean-up; Keep zero Bridges to assert that the global variable is not deleted and that the matching range is not reduced to bypass the problem.

(a) Receiving and inspection: open-opening model trajectory testing for the production structure of the open-end bridge; Open E2E The test construction for Bridge is still available. Thereafter re-executed SPR01 to check the complete stack and then determine whether it can be corrected.
