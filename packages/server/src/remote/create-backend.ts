import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RemoteTarget } from "@pixcode/shared";
import { getAppConfigDir } from "@pixcode/services/node";
import type { IRemoteBackend } from "./backend.js";
import { SSH_KNOWN_HOST_KEYS_FILE_NAME } from "./sshAuth.js";

export async function createRemoteBackend(target: RemoteTarget): Promise<IRemoteBackend> {
  switch (target.kind) {
    case "ssh": {
      const { SSHBackend } = await import("./ssh-backend.js");
      let privateKey: string | Buffer | undefined;
      if (target.privateKeyPath) {
        const keyPath = target.privateKeyPath.replace(/^~/, homedir());
        privateKey = await readFile(keyPath);
      }

      return new SSHBackend({
        host: target.host,
        port: target.port,
        username: target.username,
        password: target.password,
        privateKeyPath: target.privateKeyPath,
        privateKeyPassphrase: target.privateKeyPassphrase,
        privateKey,
        // One trust file per server process; getAppConfigDir() is the existing app-data path authority.
        knownHostKeysFilePath: join(getAppConfigDir(), SSH_KNOWN_HOST_KEYS_FILE_NAME),
      });
    }
    case "wsl": {
      const { WSLBackend } = await import("./wsl-backend.js");
      return new WSLBackend(target);
    }
    case "docker": {
      const { DockerBackend } = await import("./docker-backend.js");
      return new DockerBackend(target);
    }
    case "server":
      throw new Error(
        "server remote target connects to an existing server and has no deploy backend",
      );
  }
}
