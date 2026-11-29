import { execFile, spawn } from "node:child_process";
import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";

// Non-CLI processes (Electron/Host, Storage Preparation Worker) only load modules and do not intercept the original entry.
if (process.argv.includes("app-server") && process.argv.includes("--stdio")) {
  // A transparent stdio proxy preloaded only by this group of WDIO. The real Host/CLI completes saving, parsing and execution;
  // The failure is at the transport boundary, does not modify the business object, and does not log authentication or model credentials for other RPCs.
  // WDIO injects the preload with a file:// URL (Windows does not accept bare absolute paths), which is stripped in the same form here.
  const preload = `--import=${JSON.stringify(import.meta.url)}`;
  const child = spawn(process.execPath, process.argv.slice(1), {
    stdio: ["pipe", "pipe", "inherit"],
    // Only the current agent preload is removed, and other Node parameters such as coverage collection are retained to prevent recursive agent startup.
    env: {
      ...process.env,
      NODE_OPTIONS: (process.env.NODE_OPTIONS ?? "").replace(preload, "").trim(),
    },
  });
  const root = process.env.PIXCODE_E2E_ARTIFACT_DIR;
  const control = join(root, "subagent-config-control.json");
  const log = join(root, `subagent-config-rpc-${child.pid}.jsonl`);
  // Reason for fix: CLI on Windows is created in Job by native helper (pixcode-runtime-host.exe) exclusive to each CLI,
  // process.ppid is a helper, not a Host, and the assertion "both CLIs belong to the same Host" will be a false positive. When the parent process is the helper
  // Go up one level again (the helper is started directly by the Host); other platforms maintain process.ppid with non-helper parent processes.
  const hostPid =
    process.platform === "win32"
      ? new Promise((resolveHostPid) =>
          execFile(
            "powershell.exe",
            [
              "-NoProfile",
              "-Command",
              `$p = Get-CimInstance Win32_Process -Filter "ProcessId=${process.ppid}"; "$($p.Name)|$($p.ParentProcessId)"`,
            ],
            { windowsHide: true },
            (error, stdout) => {
              const [name, parentPid] = String(stdout).trim().split("|");
              resolveHostPid(
                !error &&
                  name?.toLowerCase() === "pixcode-runtime-host.exe" &&
                  Number(parentPid) > 0
                  ? Number(parentPid)
                  : process.ppid,
              );
            },
          ),
        )
      : Promise.resolve(process.ppid);
  const pending = new Map();
  let outbound = Promise.resolve(),
    inbound = Promise.resolve();
  const writeLog = async (event) =>
    appendFile(
      log,
      JSON.stringify({
        time: Date.now(),
        pid: child.pid,
        hostPid: await hostPid,
        cwd: process.cwd(),
        ...event,
      }) + "\n",
    );
  createInterface({ input: child.stdout }).on("line", (line) => {
    outbound = outbound
      .then(async () => {
        let frame;
        try {
          frame = JSON.parse(line);
        } catch {
          process.stdout.write(line + "\n");
          return;
        }
        if (frame.method === "subagents/readRuntimeConfig") {
          const state = JSON.parse(await readFile(control, "utf8").catch(() => "{}"));
          const sessionId = frame.params.sessionId;
          const failed = state.failedSessionIds?.includes(sessionId) === true;
          await writeLog({ kind: "read", sessionId, failed });
          // Reloading no longer blocks RPCs; shutdown cases keep requests pending at test transport boundaries, independently verifying true disconnect cancellation.
          if (state.heldSessionIds?.includes(sessionId)) {
            await writeLog({ kind: "held", sessionId });
            return;
          }
          if (failed) {
            child.stdin.write(
              JSON.stringify({
                id: frame.id,
                error: { code: -32603, message: "E2E_CONFIG_UNAVAILABLE" },
              }) + "\n",
            );
            return;
          }
          pending.set(frame.id, sessionId);
        }
        process.stdout.write(line + "\n");
      })
      .catch((error) => {
        process.stderr.write(String(error));
        process.exitCode = 1;
        child.kill();
      });
  });
  createInterface({ input: process.stdin })
    .on("line", (line) => {
      inbound = inbound
        .then(async () => {
          const frame = JSON.parse(line);
          if (pending.has(frame.id)) {
            await writeLog({
              kind: "snapshot",
              sessionId: pending.get(frame.id),
              snapshot: frame.result,
              error: frame.error,
            });
            pending.delete(frame.id);
          }
          child.stdin.write(line + "\n");
        })
        .catch((error) => {
          process.stderr.write(String(error));
          process.exitCode = 1;
          child.kill();
        });
    })
    .on("close", () => {
      void inbound.then(() => child.stdin.end());
    });
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => child.kill(signal));
  child.on("exit", (code) => {
    void Promise.all([inbound, outbound]).finally(() => process.exit(code ?? 1));
  });
  // The preloading phase waits for the agent sub-process to exit, and the original CLI entry of the current process cannot be executed again.
  await new Promise(() => {});
}
