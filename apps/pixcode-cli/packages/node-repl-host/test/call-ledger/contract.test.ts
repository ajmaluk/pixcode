import { expectTypeOf, it } from "vitest";
import {
  createNodeReplBrowserBrokerProxy,
  createNodeReplCallLedger,
  type NodeReplBrowserBrokerProxy,
  type NodeReplCallLedger,
  type NodeReplCallLedgerEntry,
} from "../../src/call-ledger/contract.js";

// See ledger.test.ts and browser-broker-proxy.test.ts for behavior; this contract pins the entry shape.
it("The ledger parses entries by token, and the agent exposes the native socket address", () => {
  expectTypeOf(createNodeReplCallLedger).returns.toEqualTypeOf<NodeReplCallLedger>();
  expectTypeOf<NodeReplCallLedger["resolve"]>().returns.toEqualTypeOf<
    NodeReplCallLedgerEntry | undefined
  >();
  expectTypeOf(
    createNodeReplBrowserBrokerProxy,
  ).returns.toEqualTypeOf<NodeReplBrowserBrokerProxy>();
  expectTypeOf<NodeReplBrowserBrokerProxy["connection"]>().toEqualTypeOf<{ socketPath: string }>();
});
