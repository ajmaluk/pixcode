import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";

import * as v4 from "#e2e/helpers/v4-conversation";
import * as ssh from "#e2e/helpers/ssh-remote-p0";
import * as app from "#e2e/helpers/desktop-app";
import * as provider from "#e2e/helpers/custom-openai-provider";
import * as models from "#e2e/helpers/upstream-provider";
import * as network from "#e2e/helpers/conversation-session-network";

// ZCT-2120452663971209216: The remote end and the same user Desktop share ~/.pixcode/v2,and Desktop The credential database has been
// Fixed as system library source. Before the repair, Server Core could only read the system key of Desktop (there was no Secret Service in the container).
// Startup failed; after repair, Server uses its own library in <server-root>/credentials/ and shared libraries remain unchanged.
const marker = "E2E_R3_SSH_SHARED_CRED";
const providerId = "e2e-r3-ssh-shared-cred";
const providerName = "R3 SSH Shared Credentials";
const modelId = "e2e-r3-ssh-shared-cred-model";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-ssh-shared-desktop-credentials",
);
const SHARED_DIR = '"$HOME/.pixcode/v2"';
const SERVER_CREDENTIALS_DIR = '"$HOME/.pixcode/server/credentials"';
// The synthesized Desktop system library secret text is only used to make the shared library appear "os fixed" and does not contain any real credentials.
const SHARED_DESKTOP_RECORD =
  '{"e2e:shared-desktop-sentinel":"enc:v2:os:0123456789abcdef01234567:AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AAAA"}';
const SHARED_SHA_COMMAND = `cat ${SHARED_DIR}/credentials.json ${SHARED_DIR}/credential-source | sha256sum | cut -c1-64`;

let tunnel: { baseURL: string; close(): Promise<void> } | undefined;
// Bug reason (review): Originally, the connection configuration was recorded before the pre-check, and the cleanup only looked at whether the configuration existed; when the pre-check failed
// The target server will still be stopped and its existing credentials will be deleted, and unchecked shared credential files will be overwritten directly.
// Repair: The pre-check covers all preset paths, and the ownership is recorded only after the preset is successful. Cleaning only processes the resources of this run.
let ownedConfig: ReturnType<typeof ssh.readSSHRuntimeConfig> | undefined;

function readFact(stdout: string, name: string): string {
  const line = stdout.split("\n").find((entry) => entry.startsWith(`${name}=`));
  if (line === undefined) throw new Error(`${marker}: Remote fact ${name} is missing: ${stdout}`);
  return line.slice(name.length + 1).trim();
}

describe(`${marker}: the remote uses the Server's own credential store when the same-machine Desktop has pinned the system store`, () => {
  after(async () => {
    await tunnel?.close();
    await browser.electron.restoreAllMocks();
    await app.clearAppData();
    if (ownedConfig) {
      // The preset shared libraries and Server's own libraries in this case only belong to this run; clean them up after stopping the Server started by this connection.
      await ssh.runSSHCommand(
        ownedConfig,
        `"$HOME/.pixcode/server/bin/pixcode" stop --wait --json >/dev/null 2>&1; rm -rf ${SERVER_CREDENTIALS_DIR} ${SHARED_DIR}/credential-source ${SHARED_DIR}/credentials.json`,
      );
    }
  });

  it("After the first connection installation, Provisioning is written to the own library and shared library unchanged, and the remote project is completed.", async function () {
    this.timeout(5 * 60_000);
    const activeConfig = ssh.readSSHRuntimeConfig(marker);
    const seeded = await ssh.runSSHCommand(
      activeConfig,
      [
        "set -e",
        // Shared library status is only meaningful on a brand new remote HOME; existing prepared results will distort the judgment of this case.
        `test ! -e ${SERVER_CREDENTIALS_DIR} || { echo "precondition=server-credentials-exists"; exit 0; }`,
        `test ! -e ${SHARED_DIR}/credential-secret || { echo "precondition=shared-secret-exists"; exit 0; }`,
        `test ! -e ${SHARED_DIR}/credentials.json || { echo "precondition=shared-credentials-exists"; exit 0; }`,
        `test ! -e ${SHARED_DIR}/credential-source || { echo "precondition=shared-source-exists"; exit 0; }`,
        `mkdir -p ${SHARED_DIR}`,
        `printf 'os\\n' > ${SHARED_DIR}/credential-source`,
        `printf '%s' '${SHARED_DESKTOP_RECORD}' > ${SHARED_DIR}/credentials.json`,
        `chmod 600 ${SHARED_DIR}/credential-source ${SHARED_DIR}/credentials.json`,
        "echo precondition=fresh",
        `echo "shared=$(${SHARED_SHA_COMMAND})"`,
      ].join("\n"),
    );
    // Do not record ownership when a preset fails midway: it is better to leave residue than to delete files that may not belong to this run.
    if (readFact(seeded.stdout, "precondition") === "fresh") ownedConfig = activeConfig;
    expect(readFact(seeded.stdout, "precondition")).toBe("fresh");
    const sharedBefore = readFact(seeded.stdout, "shared");

    await v4.prepareV4ConversationE2E({ skipProvider: true });
    const activeTunnel = await ssh.createSSHReplayTunnel(activeConfig, marker);
    tunnel = activeTunnel;
    await provider.seedCustomOpenAIChatCompletionsProvider({
      providerId,
      providerName,
      modelId,
      baseURL: activeTunnel.baseURL,
    });
    await provider.refreshSeededOpenAIProvidersThroughSettings([providerName]);
    await mkdir(artifactDir, { recursive: true });

    const tab = await ssh.connectSSHWorkspace({
      config: activeConfig,
      caseMarker: marker,
      workspacePath: activeConfig.workspacePaths[0],
    });
    if (!tab.workspaceIdentity) throw new Error(`${marker}: Remote workspace identity is missing`);
    expect(parseRemoteWorkspaceIdentity(tab.workspaceIdentity)?.sourceServerId).toBeTruthy();

    // Only the existence, permissions, prefix count and hash are read, no credential values ​​are read.
    const storage = await ssh.runSSHCommand(
      activeConfig,
      [
        `echo "shared=$(${SHARED_SHA_COMMAND})"`,
        `echo "sharedSecret=$(test -e ${SHARED_DIR}/credential-secret && echo present || echo absent)"`,
        `echo "serverDirMode=$(stat -c %a ${SERVER_CREDENTIALS_DIR})"`,
        `echo "serverSecretMode=$(stat -c %a ${SERVER_CREDENTIALS_DIR}/credential-secret)"`,
        `echo "serverEnvValues=$(grep -o '"enc:v2:env:' ${SERVER_CREDENTIALS_DIR}/credentials.json | wc -l)"`,
      ].join("\n"),
    );
    const facts = {
      sharedUnchanged: readFact(storage.stdout, "shared") === sharedBefore,
      sharedSecret: readFact(storage.stdout, "sharedSecret"),
      serverDirMode: readFact(storage.stdout, "serverDirMode"),
      serverSecretMode: readFact(storage.stdout, "serverSecretMode"),
      serverEnvValues: Number(readFact(storage.stdout, "serverEnvValues")),
    };
    await writeFile(resolve(artifactDir, "storage-facts.json"), JSON.stringify(facts, null, 2));
    expect(facts.sharedUnchanged).toBe(true);
    expect(facts.sharedSecret).toBe("absent");
    expect(facts.serverDirMode).toBe("700");
    expect(facts.serverSecretMode).toBe("600");
    // Provisioning's allowlist credentials are encrypted by the Server's own credential-secret and then written to its own library.
    expect(facts.serverEnvValues).toBeGreaterThan(0);

    await models.selectUpstreamProviderModelById(modelId, {
      includePlainModelFallback: false,
      providerId,
      providerName,
    });
    await models.selectUpstreamThoughtLevelValue("disabled");
    const requestStart = await network.getUpstreamRequestRecordCount();
    const prompt = `${marker}_PROMPT`;
    const reply = `${marker}_REPLY`;
    await v4.sendV4PromptAndWaitAccepted(
      `${prompt}: reply with only ${reply}`,
      prompt,
      `${marker}: First send was not accepted`,
    );
    await network.waitForUpstreamRequest(
      { lastUserMessageIncludes: [prompt] },
      `${marker}: Remote request did not reach the replay service`,
      90_000,
      { afterIndex: requestStart - 1 },
    );

    // The Agent pulled up by Core must read and write the same credential file as Core. The remote Agent will exit after the round (measured process tree
    // only Supervisor/Core is left), so reading during controlled-stream delayed reply: the request has arrived at the playback service,
    // The Agent that initiated the request must still be running. Agent will change the process title to pixcode-cli (override cmdline), and its plug-in sub-process
    // It is still pixcode.cjs __pixcode-plugin-host; both are checked according to the exec time environment. The value of Core is written to process.env at runtime,
    // /proc can only see the exec environment, so Core is not included.
    const agent = await ssh.runSSHCommand(
      activeConfig,
      [
        `echo "expected=PIXCODE_CREDENTIALS_FILE=$(cd ${SERVER_CREDENTIALS_DIR} && pwd -P)/credentials.json"`,
        "for d in /proc/[0-9]*; do",
        `  cmd=$(tr '\\0' ' ' < "$d/cmdline" 2>/dev/null) || continue`,
        '  case "$cmd" in pixcode-cli*) kind=agent;; */runtime/pixcode.cjs\\ *) kind=plugin;; *) continue;; esac',
        `  value=$(tr '\\0' '\\n' < "$d/environ" 2>/dev/null | grep '^PIXCODE_CREDENTIALS_FILE=' || echo '<missing>')`,
        '  echo "agent=${d#/proc/}|$kind|$value"',
        "done",
      ].join("\n"),
    );
    const expected = readFact(agent.stdout, "expected");
    const agentProcesses = agent.stdout
      .split("\n")
      .filter((line) => line.startsWith("agent="))
      .map((line) => {
        const [pid, kind, value] = line.slice("agent=".length).split("|");
        return { pid, kind, value };
      });
    await writeFile(
      resolve(artifactDir, "agent-env-facts.json"),
      JSON.stringify({ expected, agentProcesses }, null, 2),
    );
    expect(agentProcesses.some((entry) => entry.kind === "agent")).toBe(true);
    expect([...new Set(agentProcesses.map((entry) => entry.value))]).toEqual([expected]);

    await v4.waitForV4AssistantMessageContaining(reply, 90_000);
    await v4.waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      `${marker}: First send did not complete`,
      90_000,
    );
    await browser.saveScreenshot(resolve(artifactDir, "main-final.png"));
  });
});
