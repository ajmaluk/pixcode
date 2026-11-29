import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { buildTerminalProbeCommand } from "#e2e/helpers/web-remote-terminal-probe";

const run = promisify(execFile);

describe("MRO04 Select probes by terminal target", () => {
  it("Local probe outputs real parent process, directory and tag via Node, does not require POSIX shell", async () => {
    const command = buildTerminalProbeCommand("LOCAL", "local");
    // Local PowerShell shares the Node CLI with the POSIX shell; actual script execution is extracted and probe logic is not copied.
    const script = command.match(/^node -e "([^"]+)"$/u)?.[1];
    expect(script).toBeTruthy();
    expect(command).not.toContain("E2E_MRO04_LOCAL");
    const { stdout } = await run(process.execPath, ["-e", script!]);
    expect(stdout.trim().split(/\r?\n/u)).toEqual([
      `PTY_OWNER=${process.pid}`,
      process.cwd(),
      "E2E_MRO04_LOCAL",
    ]);
  });

  it.skipIf(process.platform === "win32")(
    "Linux SSH probe needs no remote Node and outputs the shell PID, directory, and marker",
    async () => {
      const command = buildTerminalProbeCommand("SSH", "linux-ssh");
      expect(command).not.toContain("E2E_MRO04_SSH");
      expect(command).not.toContain("node");
      const { stdout } = await run("/bin/sh", ["-c", command]);
      const [pid, cwd, marker] = stdout.trim().split(/\r?\n/u);
      expect(pid).toMatch(/^PTY_OWNER=[1-9]\d*$/u);
      expect(cwd).toBe(process.cwd());
      expect(marker).toBe("E2E_MRO04_SSH");
    },
  );
});
