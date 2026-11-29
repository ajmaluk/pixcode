import { PIXCODE_AGENT_PROVIDER } from "@pixcode/shared";
import type { IRemoteBackend } from "@pixcode/server/remote/backend.js";
import { type DeployLoggers, waitForClose } from "@pixcode/server/remote/deployShared.js";
import { quotePosixPathArg } from "@pixcode/server/remote/posixShell.js";

export async function repairLegacyRemoteOfficialPluginDirectoryPermissions(params: {
  backend: IRemoteBackend;
  loggers: DeployLoggers;
  remoteOfficialPluginDir: string;
}): Promise<boolean> {
  // Older builds repacking packages tar on Windows wrote directory mode 0666, which after remote umask
  // became non-traversable 0644. When upgrading from 3.3.3 to 3.3.4, files may be intact yet version changed so packages must still be replaced;
  // thus permission repair must bind to the "about to replace packages" deploy path rather than the healthy remote incremental skip path.
  // IRemoteBackend.exists only promises to check remote files (SSH / Docker use test -f),
  // so directory existence and chmod must be combined in a single remote shell command.
  params.loggers.logWarn(
    `[pixcode-agent-deploy] ${PIXCODE_AGENT_PROVIDER}: checking and repairing legacy builtin plugin directory permissions ${params.remoteOfficialPluginDir}`,
  );
  const quotedRemoteOfficialPluginDir = quotePosixPathArg(params.remoteOfficialPluginDir);
  const stream = await params.backend.exec(
    `if [ -d ${quotedRemoteOfficialPluginDir} ]; then command chmod -R u+rwX ${quotedRemoteOfficialPluginDir}; fi`,
  );
  try {
    await waitForClose(stream);
    return true;
  } catch (error) {
    // chmod is only a pre-repair for old WSL bad-permission directories; actual deploy success/failure is determined by the subsequent packages replacement.
    // Some SSH / Docker bind mounts or ACL environments may reject chmod while rm/tar replacement still succeeds.
    params.loggers.logWarn(
      `[pixcode-agent-deploy] ${PIXCODE_AGENT_PROVIDER}: failed to repair legacy builtin plugin directory permissions; continuing with packages replacement: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return false;
  }
}
