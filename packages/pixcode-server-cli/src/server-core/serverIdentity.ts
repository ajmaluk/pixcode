import { validateServerInstallOwnership } from "../runtime/installationOwnership.js";
import { resolveServerLayout } from "../runtime/paths.js";

/**
 * Reads the installation-level Server identity. Real Supervisor launches must provide server root;
 * when omitted, keep HTTP factory compatibility for embedding/unit tests and let the caller decide on hostname fallback.
 */
export async function resolveCoreServerId(
  serverRoot = process.env.PIXCODE_SERVER_ROOT?.trim(),
): Promise<string | undefined> {
  if (!serverRoot) return undefined;
  const ownership = await validateServerInstallOwnership(resolveServerLayout(serverRoot));
  return ownership.installationId;
}
