import type { WorkspaceMcpTrustContract } from "./contract.js";

export async function exampleWorkspaceMcpTrust(authority: WorkspaceMcpTrustContract) {
  const items = await authority.inspect();
  const first = Object.entries(items)[0];
  if (!first) return;
  // The actual call must come from an explicit audit action by the user on the current row.
  await authority.decide(first[0], first[1].declarationDigest, true);
}
