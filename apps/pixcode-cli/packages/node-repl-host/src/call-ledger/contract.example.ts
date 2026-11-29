import { createNodeReplCallLedger } from "./contract.js";

/** One js call: open entry → broker writes facts according to token → result assembly reads facts → close entry. */
export function exampleOneCall(): number {
  const ledger = createNodeReplCallLedger();
  const call = ledger.open({ session_id: "session-1", runtime_scope: "main" });
  ledger.resolve(call.token)?.facts.cuaApps.push({ appKey: "darwin:com.apple.notes" });
  const recorded = call.facts.cuaApps.length;
  call.close();
  return recorded;
}
