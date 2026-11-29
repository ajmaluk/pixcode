import { writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { IRemoteBackend } from "@pixcode/server/remote/backend.js";
import {
  buildRemoteExecutableReplaceCommand,
  waitForClose,
} from "@pixcode/server/remote/deployShared.js";
import { buildWriteLiteralFileCommand } from "@pixcode/server/remote/posixShell.js";

export function isWslBackend(backend: IRemoteBackend): boolean {
  return (backend as { kind?: string }).kind === "wsl";
}

export async function deployRemoteAgentWrapper(params: {
  backend: IRemoteBackend;
  content: string;
  remoteWrapperPath: string;
}): Promise<void> {
  const remoteWrapperTempPath = `${params.remoteWrapperPath}.new`;
  if (isWslBackend(params.backend)) {
    const localTempPath = join(tmpdir(), `pixcode-agent-wrapper-${process.pid}-${Date.now()}.sh`);
    try {
      // Historical note: WSLBackend previously launched via `wsl.exe -- bash -lc <command>`, where the default shell
      // prematurely expanded `$HOME`, `$runtime_root`, and `$@` in multiline shell args, producing a broken wrapper `exec "/node" ...`;
      // hence WSL switched to byte-uploading a temp file. The root cause was fixed by switching buildWslArgs to `--exec` (R3-ISSUE-024);
      // keep the upload path for now until Windows real-device verification closes that issue, then evaluate merging back into SSH's remote shell write path.
      await writeFile(localTempPath, params.content, "utf8");
      await params.backend.upload(localTempPath, remoteWrapperTempPath);
      const replaceStream = await params.backend.exec(
        buildRemoteExecutableReplaceCommand(remoteWrapperTempPath, params.remoteWrapperPath),
      );
      await waitForClose(replaceStream);
    } finally {
      await rm(localTempPath, { force: true });
    }
    return;
  }

  const stream = await params.backend.exec(
    [
      buildWriteLiteralFileCommand(remoteWrapperTempPath, params.content),
      buildRemoteExecutableReplaceCommand(remoteWrapperTempPath, params.remoteWrapperPath),
    ].join(" && "),
  );
  await waitForClose(stream);
}
