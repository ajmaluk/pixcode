/**
 * cli-official-command-endpoint standard call: the agent entry creates an endpoint, and the execution port of each session is wrapped with it.
 */
import type { ExecutionPort } from "@pixcode/contracts";
import type {
  CliOfficialCommandEndpointContract,
  OfficialCommandEndpointOptions,
  OfficialCommandWorkspace,
} from "./contract.js";

export function exampleCliOfficialCommandEndpoint(
  contract: CliOfficialCommandEndpointContract,
  options: OfficialCommandEndpointOptions,
  sessionId: string,
  workspace: OfficialCommandWorkspace,
  basePort: ExecutionPort,
): { port: ExecutionPort; close: () => Promise<void> } {
  const endpoint = contract.createOfficialCommandEndpoint(options);
  const port = contract.withOfficialCommandEnv(basePort, () =>
    endpoint.envForSession(sessionId, workspace),
  );
  // The agent is closed when it exits: the token is invalidated and the socket directory is deleted.
  return { port, close: () => endpoint.close() };
}
