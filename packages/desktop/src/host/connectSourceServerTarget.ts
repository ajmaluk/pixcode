import type { RemoteTarget } from "@pixcode/shared";
import type { SourceServerDirectory } from "./sourceServerDirectory.js";
import {
  type ConnectSourceServerOptions,
  type SourceServerConnectionManager,
} from "./sourceServerConnectionManager.js";

/** Host manual connection entry: the directory holds profile/credentials, and the Manager determines the actual connection ownership. */
export async function connectSourceServerTarget(
  directory: Pick<SourceServerDirectory, "ensureProfile">,
  manager: Pick<SourceServerConnectionManager, "connect">,
  options: Omit<ConnectSourceServerOptions, "profile" | "target"> & {
    target: Exclude<RemoteTarget, { kind: "server" }>;
  },
) {
  const profile = await directory.ensureProfile(options.target, { deferCredentials: true });
  const connection = await manager.connect({
    ...options,
    profile,
    onAuthenticatedUpgradeRequired: async () => {
      // Only the flight that actually performs this authentication can submit credentials; requests to join the background flight will not inherit the qualifications.
      options.context?.signal?.throwIfAborted();
      await directory.ensureProfile(options.target);
    },
  });
  options.context?.signal?.throwIfAborted();
  // When the Manager returns reuse facts, this input does not participate in the final connection; the original profile and credential refs are retained.
  const committedProfile = connection.reusedConnectionTarget
    ? profile
    : await directory.ensureProfile(options.target);
  return { profile: committedProfile, connection };
}
