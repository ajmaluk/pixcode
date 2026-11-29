import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createProcessProbe,
  PROCESS_PROBE_MAX_CONSECUTIVE_FAILURES,
  PROCESS_PROBE_SAMPLE_TIMEOUT_MS,
} from "../src/device/process-probe.js";

/** Typical output of macOS `ps -eo pid=,ppid=,rss=,cputime=`: 100 → 101 → 102 a tree, 200 and 300 are independent. */
const DARWIN_PROCESS_TABLE = [
  "  100     1     50   0:01.00",
  "  101   100     25   0:00.50",
  "  102   101     10   1:02.25",
  "  200     1     30   0:00.00",
  "  300     1     15  10:00.00",
].join("\n");

/** The first 15 fields of `/proc/<pid>/stat`: comm allows spaces and parentheses, and the parsing must be bounded by the last `)`. */
function linuxStatLine(input: {
  pid: number;
  parentPid: number;
  processGroupId: number;
  utimeTicks: number;
  stimeTicks: number;
}): string {
  return [
    String(input.pid),
    "(node (worker))",
    "S",
    String(input.parentPid),
    String(input.processGroupId),
    "0",
    "-1",
    "-1",
    "4194304",
    "1234",
    "0",
    "0",
    "0",
    String(input.utimeTicks),
    String(input.stimeTicks),
    "0",
    "0",
  ].join(" ");
}

function linuxStatusText(rssKb: number): string {
  return ["Name:\tnode", "State:\tS (sleeping)", `VmRSS:\t   ${rssKb} kB`, ""].join("\n");
}

function commandResult(stdout: string) {
  return { status: 0, stderr: "", stdout };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Universal Process Probe - macOS", () => {
  it("According to the pid list, ps collects the entire process tree and outputs the RSS and accumulated CPU time of each process.", async () => {
    const execFile = vi.fn(async () => commandResult(DARWIN_PROCESS_TABLE));

    const probe = createProcessProbe({ execFile, platform: "darwin" });
    const trees = await probe.sampleProcessTrees([100, 200, 999]);

    expect(execFile).toHaveBeenCalledOnce();
    expect(execFile).toHaveBeenCalledWith(
      "ps",
      ["-eo", "pid=,ppid=,rss=,cputime="],
      expect.objectContaining({ encoding: "utf8", timeout: PROCESS_PROBE_SAMPLE_TIMEOUT_MS }),
    );
    expect(trees).toEqual(
      new Map([
        [
          100,
          [
            { pid: 100, rssKb: 50, cpuTimeMs: 1_000 },
            { pid: 101, rssKb: 25, cpuTimeMs: 500 },
            { pid: 102, rssKb: 10, cpuTimeMs: 62_250 },
          ],
        ],
        [200, [{ pid: 200, rssKb: 30, cpuTimeMs: 0 }]],
      ]),
    );
  });

  it("One ps sampling by process group and parameter with -g", async () => {
    const execFile = vi.fn(async () =>
      commandResult(["  400     20   0:02.00", "  401     30   1-00:00:00"].join("\n")),
    );

    const probe = createProcessProbe({ execFile, platform: "darwin" });
    const samples = await probe.sampleProcessGroup(4_242);

    expect(execFile).toHaveBeenCalledOnce();
    expect(execFile).toHaveBeenCalledWith(
      "ps",
      ["-o", "pid=,rss=,cputime=", "-g", "4242"],
      expect.objectContaining({ encoding: "utf8", timeout: PROCESS_PROBE_SAMPLE_TIMEOUT_MS }),
    );
    expect(samples).toEqual([
      { pid: 400, rssKb: 20, cpuTimeMs: 2_000 },
      { pid: 401, rssKb: 30, cpuTimeMs: 86_400_000 },
    ]);
  });

  it("Do not start any external processes when the pid list is empty", async () => {
    const execFile = vi.fn(async () => commandResult(""));

    const probe = createProcessProbe({ execFile, platform: "darwin" });

    expect(await probe.sampleProcessTrees([])).toEqual(new Map());
    expect(await probe.sampleProcessTrees([0, -1, 1.5])).toEqual(new Map());
    expect(execFile).not.toHaveBeenCalled();
  });
});

describe("Universal Process Probe - Linux", () => {
  function createProcFileSystem(rssByPid: ReadonlyMap<number, number | undefined>) {
    const statByPid = new Map<number, string>([
      [
        100,
        linuxStatLine({
          pid: 100,
          parentPid: 1,
          processGroupId: 100,
          utimeTicks: 130,
          stimeTicks: 20,
        }),
      ],
      [
        101,
        linuxStatLine({
          pid: 101,
          parentPid: 100,
          processGroupId: 100,
          utimeTicks: 5,
          stimeTicks: 5,
        }),
      ],
      [
        500,
        linuxStatLine({
          pid: 500,
          parentPid: 1,
          processGroupId: 500,
          utimeTicks: 0,
          stimeTicks: 0,
        }),
      ],
    ]);
    const listProcDirectory = vi.fn(async () => ["1", "100", "101", "500", "self", "cpuinfo"]);
    const readProcFile = vi.fn(async (path: string) => {
      const match = /^\/proc\/(\d+)\/(stat|status)$/u.exec(path);
      if (!match) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
      const pid = Number(match[1]);
      if (match[2] === "stat") {
        const stat = statByPid.get(pid);
        if (!stat) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
        return stat;
      }
      const rssKb = rssByPid.get(pid);
      // The process exited between reads: status has disappeared and the probe must skip that pid instead of throwing an error.
      if (rssKb === undefined) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
      return linuxStatusText(rssKb);
    });
    return { listProcDirectory, readProcFile };
  }

  it("Read /proc's stat and status without calling any child_process API", async () => {
    const execFile = vi.fn(async () => commandResult(""));
    const { listProcDirectory, readProcFile } = createProcFileSystem(
      new Map([
        [100, 50],
        [101, 25],
        [500, 90],
      ]),
    );

    const probe = createProcessProbe({
      execFile,
      listProcDirectory,
      platform: "linux",
      readProcFile,
    });
    const trees = await probe.sampleProcessTrees([100]);

    expect(execFile).not.toHaveBeenCalled();
    expect(trees).toEqual(
      new Map([
        [
          100,
          [
            { pid: 100, rssKb: 50, cpuTimeMs: 1_500 },
            { pid: 101, rssKb: 25, cpuTimeMs: 100 },
          ],
        ],
      ]),
    );
    const readPaths = readProcFile.mock.calls.map(([path]) => path);
    expect(readPaths).toContain("/proc/100/stat");
    expect(readPaths).toContain("/proc/100/status");
    // Only the pid that falls in the target process tree needs to read status.
    expect(readPaths).not.toContain("/proc/500/status");
  });

  it("This pid is skipped when the process exits during reading without throwing an error", async () => {
    const { listProcDirectory, readProcFile } = createProcFileSystem(
      new Map([
        [100, 50],
        [101, undefined],
      ]),
    );

    const probe = createProcessProbe({ listProcDirectory, platform: "linux", readProcFile });

    expect(await probe.sampleProcessTrees([100])).toEqual(
      new Map([[100, [{ pid: 100, rssKb: 50, cpuTimeMs: 1_500 }]]]),
    );
  });

  it("Filter /proc by pgid, do not start the process", async () => {
    const execFile = vi.fn(async () => commandResult(""));
    const { listProcDirectory, readProcFile } = createProcFileSystem(
      new Map([
        [100, 50],
        [101, 25],
        [500, 90],
      ]),
    );

    const probe = createProcessProbe({
      execFile,
      listProcDirectory,
      platform: "linux",
      readProcFile,
    });

    expect(await probe.sampleProcessGroup(100)).toEqual([
      { pid: 100, rssKb: 50, cpuTimeMs: 1_500 },
      { pid: 101, rssKb: 25, cpuTimeMs: 100 },
    ]);
    expect(execFile).not.toHaveBeenCalled();
  });

  it("There is no sample this time when /proc is unreadable.", async () => {
    const listProcDirectory = vi.fn(async () => {
      throw new Error("EACCES");
    });

    const probe = createProcessProbe({
      listProcDirectory,
      platform: "linux",
      readProcFile: async () => "",
    });

    expect(await probe.sampleProcessTrees([100])).toBeUndefined();
  });
});

describe("Universal Process Probe - Windows", () => {
  const TASKLIST_OUTPUT = [
    '"node.exe","100","Console","1","12,345 K"',
    '"node.exe","200","Console","1","8,192 K"',
  ].join("\r\n");

  it("A tasklist call, the sample has no CPU time field", async () => {
    const execFile = vi.fn(async () => commandResult(TASKLIST_OUTPUT));

    const probe = createProcessProbe({ execFile, platform: "win32" });
    const trees = await probe.sampleProcessTrees([100, 200]);

    expect(execFile).toHaveBeenCalledOnce();
    expect(execFile).toHaveBeenCalledWith(
      "tasklist",
      ["/FO", "CSV", "/NH"],
      expect.objectContaining({ timeout: PROCESS_PROBE_SAMPLE_TIMEOUT_MS, windowsHide: true }),
    );
    // Windows has only direct process memory and no accumulated CPU time; the field must be absent and not filled with 0.
    expect(trees).toEqual(
      new Map([
        [100, [{ pid: 100, rssKb: 12_345 }]],
        [200, [{ pid: 200, rssKb: 8_192 }]],
      ]),
    );
    expect(execFile.mock.calls.every(([command]) => command === "tasklist")).toBe(true);
  });

  it("Windows does not have process group semantics and directly returns no sample and does not start the process.", async () => {
    const execFile = vi.fn(async () => commandResult(TASKLIST_OUTPUT));

    const probe = createProcessProbe({ execFile, platform: "win32" });

    expect(await probe.sampleProcessGroup(4_242)).toBeUndefined();
    expect(execFile).not.toHaveBeenCalled();
  });
});

describe("Generic process probe - timeout and failure deactivation", () => {
  it("Returns no sample after more than 1 second", async () => {
    vi.useFakeTimers();
    const execFile = vi.fn(() => new Promise<never>(() => undefined));

    const probe = createProcessProbe({ execFile, platform: "darwin" });
    const pending = probe.sampleProcessTrees([100]);
    await vi.advanceTimersByTimeAsync(PROCESS_PROBE_SAMPLE_TIMEOUT_MS);

    expect(await pending).toBeUndefined();
  });

  it("After 3 consecutive failures, external commands will no longer be called and will be restored after reset.", async () => {
    const execFile = vi.fn(async () => ({ status: 1, stderr: "boom", stdout: "" }));

    const probe = createProcessProbe({ execFile, platform: "darwin" });
    for (let attempt = 0; attempt < PROCESS_PROBE_MAX_CONSECUTIVE_FAILURES; attempt += 1) {
      expect(await probe.sampleProcessTrees([100])).toBeUndefined();
    }
    expect(execFile).toHaveBeenCalledTimes(PROCESS_PROBE_MAX_CONSECUTIVE_FAILURES);

    expect(await probe.sampleProcessTrees([100])).toBeUndefined();
    expect(await probe.sampleProcessGroup(4_242)).toBeUndefined();
    expect(execFile).toHaveBeenCalledTimes(PROCESS_PROBE_MAX_CONSECUTIVE_FAILURES);

    probe.reset();
    expect(await probe.sampleProcessTrees([100])).toBeUndefined();
    expect(execFile).toHaveBeenCalledTimes(PROCESS_PROBE_MAX_CONSECUTIVE_FAILURES + 1);
  });

  it("One success will clear the consecutive failure count.", async () => {
    const stdout = ["  100     1     50   0:01.00"].join("\n");
    let shouldFail = true;
    const execFile = vi.fn(async () =>
      shouldFail ? { status: 1, stderr: "boom", stdout: "" } : commandResult(stdout),
    );

    const probe = createProcessProbe({ execFile, platform: "darwin" });
    expect(await probe.sampleProcessTrees([100])).toBeUndefined();
    expect(await probe.sampleProcessTrees([100])).toBeUndefined();
    shouldFail = false;
    expect(await probe.sampleProcessTrees([100])).toEqual(
      new Map([[100, [{ pid: 100, rssKb: 50, cpuTimeMs: 1_000 }]]]),
    );
    shouldFail = true;
    expect(await probe.sampleProcessTrees([100])).toBeUndefined();
    expect(await probe.sampleProcessTrees([100])).toBeUndefined();
    expect(await probe.sampleProcessTrees([100])).toBeUndefined();

    expect(execFile).toHaveBeenCalledTimes(6);
  });

  it("Every time it fails, the reason is handed over to the observation callback.", async () => {
    const onSampleFailed = vi.fn();
    const probe = createProcessProbe({
      execFile: async () => ({ status: 1, stderr: "ps: permission denied", stdout: "" }),
      onSampleFailed,
      platform: "darwin",
    });

    expect(await probe.sampleProcessTrees([100])).toBeUndefined();

    expect(onSampleFailed).toHaveBeenCalledOnce();
    expect(String(onSampleFailed.mock.calls[0]?.[0])).toContain("permission denied");
  });

  it("Linux /proc scan no longer initiates remaining batches after timeout", async () => {
    const pids = Array.from({ length: 400 }, (_, index) => index + 100);
    let elapsedMs = 0;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => elapsedMs);
    const readProcFile = vi.fn(async () => {
      // Each read advances 20 milliseconds of virtual time, and it will definitely hit the 1 second budget before 400 pids are scanned.
      elapsedMs += 20;
      return "";
    });

    const probe = createProcessProbe({
      listProcDirectory: async () => pids.map(String),
      platform: "linux",
      readProcFile,
    });

    expect(await probe.sampleProcessTrees([100])).toBeUndefined();
    // Batch boundary check budget: The number of reads is much smaller than the total number of pids, and no IO continues to be consumed after timeout.
    expect(readProcFile.mock.calls.length).toBeLessThan(pids.length);
    nowSpy.mockRestore();
  });

  it("treeScope is self-reported by the probe, and the caller does not need to determine the platform", () => {
    expect(createProcessProbe({ platform: "darwin" }).treeScope).toBe("process_tree");
    expect(createProcessProbe({ platform: "linux" }).treeScope).toBe("process_tree");
    expect(createProcessProbe({ platform: "win32" }).treeScope).toBe("direct_process");
  });
});
