import { execFile, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * The acceptance of Windows entry shim corresponds to the acceptance form of docs/preinstalled-tools/windows-entry-shim.md.
 * The target is node.exe: it can echo received parameters and environment, and can also spawn descendant processes.
 */
const execFileAsync = promisify(execFile);
const desktopRoot = resolve(import.meta.dirname, "..");
const builtShim = join(
  desktopRoot,
  "bundled-tools",
  `win32-${process.arch}`,
  "preinstalled-entry-shim",
  "pixcode-preinstalled-entry-shim.exe",
);
const echoProgram = [
  "process.stdout.write(JSON.stringify({",
  "argv:process.argv.slice(1),",
  "fixedDefault:process.env.SHIM_DEFAULT,",
  "fixedSet:process.env.SHIM_SET,",
  "unset:process.env.SHIM_UNSET,",
  "}));",
].join("");
const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const waitFor = async (condition: () => boolean | Promise<boolean>, timeoutMs = 10_000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error("wait condition timed out");
};

describe.skipIf(process.platform !== "win32")("Windows entry shim", () => {
  let root: string;
  let counter = 0;

  async function entry(config: {
    target?: string;
    args?: string[];
    env?: unknown[];
    raw?: string;
    directory?: string;
  }) {
    counter += 1;
    const directory = config.directory ?? join(root, `entry-${counter}`);
    await mkdir(directory, { recursive: true });
    const exe = join(directory, "tool.exe");
    await copyFile(builtShim, exe);
    await writeFile(
      join(directory, "tool.shim"),
      config.raw ??
        JSON.stringify({
          schemaVersion: 1,
          target: config.target ?? process.execPath,
          args: config.args ?? ["-e", echoProgram],
          env: config.env ?? [],
        }),
    );
    return exe;
  }

  beforeAll(async () => {
    if (!existsSync(builtShim)) {
      const result = spawnSync(
        process.execPath,
        [join(desktopRoot, "scripts/build-windows-preinstalled-entry-shim.mjs")],
        { stdio: "inherit" },
      );
      expect(result.status).toBe(0);
    }
    root = await mkdtemp(join(tmpdir(), "shim 中文 100%-"));
  }, 180_000);

  afterAll(async () => {
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it("When the parameters contain spaces, Chinese, special characters, and empty strings, the target receives the same parameters as those passed in by the caller.", async () => {
    const exe = await entry({});
    const args = [
      "带 空格",
      "中文参数",
      "100%",
      "%PATH%",
      "a^b",
      "a&b",
      'quote"inside',
      "",
      "trailing\\",
      "file:///C:/a%20b",
    ];
    const { stdout } = await execFileAsync(exe, args);
    expect(JSON.parse(stdout).argv).toEqual(args);
  });

  it("Fixed parameters in the configuration are ranked before the caller parameters, and will not be deformed if they contain quotes and backslashes.", async () => {
    const fixed = ["--install=C:\\路径 含空格\\", 'a"b', ""];
    const exe = await entry({ args: ["-e", echoProgram, "--", ...fixed] });
    const { stdout } = await execFileAsync(exe, ["caller"]);
    expect(JSON.parse(stdout).argv).toEqual([...fixed, "caller"]);
  });

  it("Process the environment according to set, default, and unset. Default does not overwrite existing values.", async () => {
    const exe = await entry({
      env: [
        { name: "SHIM_SET", action: "set", value: "配置值 100%" },
        { name: "SHIM_DEFAULT", action: "default", value: "默认值" },
        { name: "SHIM_UNSET", action: "unset" },
      ],
    });
    const env = { ...process.env, SHIM_SET: "调用方", SHIM_UNSET: "调用方" };
    const absent = JSON.parse((await execFileAsync(exe, [], { env })).stdout);
    expect(absent).toMatchObject({ fixedSet: "配置值 100%", fixedDefault: "默认值" });
    expect(absent.unset).toBeUndefined();
    const present = JSON.parse(
      (await execFileAsync(exe, [], { env: { ...env, SHIM_DEFAULT: "调用方" } })).stdout,
    );
    expect(present.fixedDefault).toBe("调用方");
  });

  it("Returns the target's exit code, including a value greater than INT_MAX", async () => {
    for (const code of [0, 5, 3221225477]) {
      const exe = await entry({ args: ["-e", `process.exit(${code})`] });
      const result = spawnSync(exe, []);
      expect(result.status).toBe(code);
    }
  });

  it.each([
    ["missing config", async (exe: string) => unlink(exe.replace(/\.exe$/, ".shim"))],
    ["invalid JSON", async (exe: string) => writeFile(exe.replace(/\.exe$/, ".shim"), "{")],
    [
      "unknown field",
      async (exe: string) =>
        writeFile(
          exe.replace(/\.exe$/, ".shim"),
          '{"schemaVersion":1,"target":"x","args":[],"env":[],"extra":1}',
        ),
    ],
    [
      "unsupported version",
      async (exe: string) =>
        writeFile(
          exe.replace(/\.exe$/, ".shim"),
          '{"schemaVersion":2,"target":"x","args":[],"env":[]}',
        ),
    ],
    [
      "target missing",
      async (exe: string) =>
        writeFile(
          exe.replace(/\.exe$/, ".shim"),
          '{"schemaVersion":1,"target":"C:\\\\missing\\\\x.exe","args":[],"env":[]}',
        ),
    ],
  ])("The exit code is 127 at %s, and the reason must be stated.", async (_name, breakConfig) => {
    const exe = await entry({});
    await breakConfig(exe);
    const result = spawnSync(exe, [], { encoding: "utf8" });
    expect(result.status).toBe(127);
    expect(result.stderr).toContain("pixcode-preinstalled-entry-shim:");
  });

  it("When you end the shim, the target and its descendants end together, and the version directory can be deleted.", async () => {
    const version = join(root, "version directory");
    await mkdir(version);
    const target = join(version, "target.exe");
    await copyFile(process.execPath, target);
    const pids = join(root, "kill-tree-pids.json");
    const program = [
      "const {spawn}=require('child_process'),{writeFileSync}=require('fs');",
      "const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});",
      `writeFileSync(${JSON.stringify(pids)},JSON.stringify([process.pid,c.pid]));`,
      "setInterval(()=>{},1000);",
    ].join("");
    const exe = await entry({ target, args: ["-e", program] });
    const shim = spawn(exe, [], { stdio: "ignore" });
    await waitFor(() => existsSync(pids));
    const [targetPid, childPid] = JSON.parse(await readFile(pids, "utf8")) as [number, number];
    expect(isAlive(targetPid)).toBe(true);
    expect(isAlive(childPid)).toBe(true);
    shim.kill();
    await once(shim, "exit");
    await waitFor(() => !isAlive(targetPid) && !isAlive(childPid));
    await rm(version, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    expect(existsSync(version)).toBe(false);
  }, 30_000);

  it("When the shim is terminated just after starting the target, the target will not remain and the version directory can be deleted.", async () => {
    const version = join(root, "immediate exit");
    await mkdir(version);
    const target = join(version, "target.exe");
    await copyFile(process.execPath, target);
    const exe = await entry({ target, args: ["-e", "setInterval(()=>{},1000)"] });
    // The pending target will only be left if the end time falls within the millisecond window of the shim's target creation; the timer is not precise enough, so use busy wait to sweep the first 40 milliseconds in steps of 0.25 milliseconds.
    for (let attempt = 0; attempt < 320; attempt += 1) {
      const shim = spawn(exe, [], { stdio: "ignore" });
      const killAt = performance.now() + (attempt % 160) * 0.25;
      while (performance.now() < killAt) continue;
      shim.kill();
      await once(shim, "exit");
    }
    // The remaining target is mapped to target.exe, and the directory cannot be deleted.
    await rm(version, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    expect(existsSync(version)).toBe(false);
  }, 120_000);

  it("When the target terminates normally, retain the descendant processes it intentionally left in the background.", async () => {
    const pidFile = join(root, "detached-pid.txt");
    const program = [
      "const {spawn}=require('child_process'),{writeFileSync}=require('fs');",
      "const c=spawn(process.execPath,['-e','setTimeout(()=>{},60000)'],{stdio:'ignore',detached:true});",
      `writeFileSync(${JSON.stringify(pidFile)},String(c.pid));`,
      "c.unref();",
    ].join("");
    const exe = await entry({ args: ["-e", program] });
    await execFileAsync(exe, []);
    const pid = Number(await readFile(pidFile, "utf8"));
    try {
      expect(isAlive(pid)).toBe(true);
    } finally {
      process.kill(pid);
    }
  }, 30_000);

  it("The entry is removed while the target is running: the new call cannot find the entry, and the running call returns the exit code of the target.", async () => {
    const exe = await entry({
      args: ["-e", "setTimeout(()=>process.exit(5),1500)"],
    });
    const running = spawn(exe, [], { stdio: "ignore" });
    await new Promise((done) => setTimeout(done, 300));
    await mkdir(join(root, "retired"), { recursive: true });
    const retired = join(root, "retired", "tool-1.exe");
    await rename(exe, retired);
    await unlink(exe.replace(/\.exe$/, ".shim"));
    expect(existsSync(exe)).toBe(false);
    const [code] = (await once(running, "exit")) as [number];
    expect(code).toBe(5);
    await rm(retired, { force: true, maxRetries: 5, retryDelay: 100 });
    expect(existsSync(retired)).toBe(false);
  }, 30_000);

  it("Replace the configuration and shim while the target is running: running calls are not affected, new calls use the new configuration", async () => {
    const exe = await entry({
      args: ["-e", "setTimeout(()=>process.exit(7),1500)"],
    });
    const running = spawn(exe, [], { stdio: "ignore" });
    await new Promise((done) => setTimeout(done, 300));
    const shimConfig = exe.replace(/\.exe$/, ".shim");
    const nextConfig = `${shimConfig}.next`;
    await writeFile(
      nextConfig,
      JSON.stringify({
        schemaVersion: 1,
        target: process.execPath,
        args: ["-e", "process.exit(9)"],
        env: [],
      }),
    );
    await rename(nextConfig, shimConfig);
    const retired = `${exe}.retired`;
    await rename(exe, retired);
    await copyFile(builtShim, exe);
    expect(spawnSync(exe, []).status).toBe(9);
    const [code] = (await once(running, "exit")) as [number];
    expect(code).toBe(7);
    await rm(retired, { force: true, maxRetries: 5, retryDelay: 100 });
  }, 30_000);

  it("Can also be launched when the target is .cmd (only for small package fixtures)", async () => {
    const script = join(root, "fixture.cmd");
    await writeFile(script, "@echo hello %1\r\n@exit /b 3\r\n");
    const exe = await entry({ target: script, args: [] });
    const result = spawnSync(exe, ["world"], { encoding: "utf8" });
    expect(result.status).toBe(3);
    expect(result.stdout).toContain("hello world");
  });

  it("Repeated construction will produce the same bytes, and entry replacement judgment will be reliable.", async () => {
    const before = await readFile(builtShim);
    const result = spawnSync(
      process.execPath,
      [join(desktopRoot, "scripts/build-windows-preinstalled-entry-shim.mjs")],
      { encoding: "utf8" },
    );
    expect(result.status).toBe(0);
    expect((await readFile(builtShim)).equals(before)).toBe(true);
  }, 180_000);
});
