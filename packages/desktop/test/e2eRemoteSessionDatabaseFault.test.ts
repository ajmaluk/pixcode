import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execInRemoteContainer } from "#e2e/helpers/remote-docker-target";
import {
  breakSessionDatabase,
  restoreSessionDatabase,
} from "#e2e/helpers/remote-session-database-fault";

vi.mock("#e2e/helpers/remote-docker-target", () => ({ execInRemoteContainer: vi.fn() }));

const run = promisify(execFile);
const databaseFiles = ["db.sqlite", "db.sqlite-wal", "db.sqlite-shm"];

// The failure target is a Linux container; real commands are executed using native Bash and a temporary directory to avoid touching the user's session library.
describe.skipIf(process.platform === "win32")("remote session database fault recovery", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "e2e-session-db-"));
    vi.mocked(execInRemoteContainer).mockImplementation(async (_container, command) => {
      expect(command.slice(0, 2)).toEqual(["bash", "-lc"]);
      const remoteDirectory = '"$HOME/.pixcode/cli/db"';
      expect(command[2]).toContain(remoteDirectory);
      return run(
        "bash",
        ["-c", command[2].replaceAll(remoteDirectory, '"$E2E_TEST_SESSION_DB_DIR"')],
        { env: { ...process.env, E2E_TEST_SESSION_DB_DIR: directory } },
      );
    });
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
    vi.resetAllMocks();
  });

  async function seedDatabase() {
    await Promise.all(
      databaseFiles.map((file) => writeFile(join(directory, file), `original ${file}`)),
    );
    return stat(join(directory, "db.sqlite"));
  }

  async function expectOriginalDatabase(inode: number) {
    expect((await readdir(directory)).sort()).toEqual([...databaseFiles].sort());
    for (const file of databaseFiles) {
      expect(await readFile(join(directory, file), "utf8")).toBe(`original ${file}`);
    }
    expect((await stat(join(directory, "db.sqlite"))).ino).toBe(inode);
  }

  it("When the preparation before injection fails, the cleanup does not delete the original library and its WAL/SHM", async () => {
    const original = await seedDatabase();
    await restoreSessionDatabase("test-container");
    await expectOriginalDatabase(original.ino);
  });

  it("After recovery in the use case, the original file and inode will still be retained after recovery again.", async () => {
    const original = await seedDatabase();
    await breakSessionDatabase("test-container");
    expect(await readFile(join(directory, "db.sqlite"), "utf8")).toBe("E2E not a sqlite database");
    await restoreSessionDatabase("test-container");
    await expectOriginalDatabase(original.ino);
    await restoreSessionDatabase("test-container");
    await expectOriginalDatabase(original.ino);
  });

  it("Refuse to inject when there is no original database, and do not leave faulty files without backup.", async () => {
    await expect(breakSessionDatabase("test-container")).rejects.toThrow();
    await restoreSessionDatabase("test-container");
    expect(await readdir(directory)).toEqual([]);
  });

  it("When a partial backup fails, restore the backed up files and keep the unmoved files", async () => {
    const original = await seedDatabase();
    await rename(join(directory, "db.sqlite"), join(directory, "db.sqlite.e2e-bak"));
    await restoreSessionDatabase("test-container");
    await restoreSessionDatabase("test-container");
    await expectOriginalDatabase(original.ino);
  });
});
