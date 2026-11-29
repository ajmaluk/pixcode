import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const nodeRequire = createRequire(import.meta.url);
// The CJS export object of the built-in module is a global singleton, and the hook is require at the call point.
// The test intercepts the real process by replacing spawnSync on the object.
const childProcess = nodeRequire("node:child_process") as {
  spawnSync: ReturnType<typeof vi.fn>;
};

import signWindowsHook from "../scripts/sign-windows-hook.cjs";

const { isWindowsPortableExecutable } = signWindowsHook as unknown as {
  isWindowsPortableExecutable: (filePath: string) => Promise<boolean>;
};

const spawnSyncMock = vi.fn();

beforeEach(() => {
  spawnSyncMock.mockReset();
  vi.spyOn(childProcess, "spawnSync").mockImplementation((...args) =>
    spawnSyncMock(...(args as Parameters<typeof spawnSyncMock>)),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function createTempFile(name: string, magic: Buffer): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "pixcode-sign-hook-"));
  const filePath = join(dir, name);
  await writeFile(filePath, magic);
  return filePath;
}

async function cleanupTempFile(filePath: string): Promise<void> {
  await rm(join(filePath, ".."), { recursive: true, force: true });
}

it("The isNest call is skipped directly and vsigntool is not triggered.", async () => {
  await signWindowsHook({ path: "C:\\app\\PixCode.exe", isNest: true });
  expect(spawnSyncMock).not.toHaveBeenCalled();
});

it("Non-PE binaries (Mach-O/ELF) skip signing and do not trigger vsigntool", async () => {
  const machO = await createTempFile(
    "sharp-darwin-arm64.node",
    Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x00, 0x00]),
  );
  const elf = await createTempFile("sharp-linux-x64.node", Buffer.from([0x7f, 0x45, 0x4c, 0x46]));
  try {
    await signWindowsHook({ path: machO });
    await signWindowsHook({ path: elf });
    expect(spawnSyncMock).not.toHaveBeenCalled();
  } finally {
    await cleanupTempFile(machO);
    await cleanupTempFile(elf);
  }
});

it("The PE (MZ) file is normally handed over to vsigntool for signature", async () => {
  const exe = await createTempFile("PixCode.exe", Buffer.from([0x4d, 0x5a, 0x90, 0x00]));
  spawnSyncMock.mockReturnValue({ status: 0 });
  try {
    await signWindowsHook({ path: exe });
    expect(spawnSyncMock).toHaveBeenCalledTimes(1);
    const [command, args] = spawnSyncMock.mock.calls[0] as unknown as [string, string[], unknown];
    expect(command).toBe("powershell.exe");
    expect(args).toContain("-FilePath");
    expect(args).toContain(exe);
  } finally {
    await cleanupTempFile(exe);
  }
});

it("vsigntool fails with error containing file path", async () => {
  const dll = await createTempFile("koffi.node", Buffer.from([0x4d, 0x5a, 0x00, 0x00]));
  spawnSyncMock.mockReturnValue({ status: 1 });
  try {
    await expect(signWindowsHook({ path: dll })).rejects.toThrow(dll);
  } finally {
    await cleanupTempFile(dll);
  }
});

it("isWindowsPortableExecutable is determined by the magic number; confirmation of non-PE and read failure are strictly distinguished", async () => {
  const pe = await createTempFile("pe.node", Buffer.from([0x4d, 0x5a]));
  const machO = await createTempFile("macho.node", Buffer.from([0xcf, 0xfa, 0xed, 0xfe]));
  const truncated = await createTempFile("short.node", Buffer.from([0x4d]));
  try {
    await expect(isWindowsPortableExecutable(pe)).resolves.toBe(true);
    await expect(isWindowsPortableExecutable(machO)).resolves.toBe(false);
    // Successfully read and less than 2 bytes: Confirm that it is impossible to be MZ, and handle it as non-PE.
    await expect(isWindowsPortableExecutable(truncated)).resolves.toBe(false);
    // Reading failure (file does not exist, path is a directory, permission/IO error) must throw an error,
    // It cannot be confused with “confirm non-PE” - otherwise the PE will miss the signature under the false impression that the signature was successful (Review CR-01).
    await expect(isWindowsPortableExecutable(join(pe, "..", "missing.node"))).rejects.toThrow();
    await expect(isWindowsPortableExecutable(join(pe, ".."))).rejects.toThrow();
    // sign() also throws up when reading fails, and does not call vsigntool and does not return success.
    await expect(signWindowsHook({ path: join(pe, "..", "missing.node") })).rejects.toThrow();
    expect(spawnSyncMock).not.toHaveBeenCalled();
  } finally {
    await cleanupTempFile(pe);
    await cleanupTempFile(machO);
    await cleanupTempFile(truncated);
  }
});
