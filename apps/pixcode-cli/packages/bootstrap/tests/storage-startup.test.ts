import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { pixcodeStorageStartupStateSchema } from "@pixcode/shared";
import { openProtocolStartupStorage } from "../src/pixcode-protocol/storage-startup.js";

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});
describe("stdio startup control frame before migration", () => {
  it("SQL will not be executed before the real Writable callback is completed; the database can be prepared without account/Provider parameters.", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-storage-wire-"));
    dirs.push(dir);
    const dbPath = join(dir, "db.sqlite");
    const packets: unknown[] = [];
    let release!: () => void;
    let observed!: () => void;
    const barrier = new Promise<void>((resolve) => {
      observed = resolve;
    });
    const output = new Writable({
      write(chunk, _encoding, callback) {
        const packet = JSON.parse(String(chunk));
        packets.push(packet);
        if (
          packet.params.phase === "migrating" &&
          packet.params.migrationId === "0001_base_session_store"
        ) {
          release = () => callback();
          observed();
        } else callback();
      },
    });
    const diagnostics: unknown[] = [];
    const opening = openProtocolStartupStorage({
      dbPath,
      output,
      onProgress: (progress) => {
        diagnostics.push(progress);
      },
    });
    await barrier;
    const reader = new DatabaseSync(dbPath);
    try {
      expect(
        reader.prepare("SELECT 1 FROM sqlite_schema WHERE name='session'").get(),
      ).toBeUndefined();
    } finally {
      reader.close();
      release();
    }
    const store = await opening;
    try {
      const states = packets.map((packet) => {
        const envelope = packet as { method: string; params: unknown };
        expect(envelope.method).toBe("startup/storageState");
        return pixcodeStorageStartupStateSchema.parse(envelope.params);
      });
      expect(states.at(-1)?.phase).toBe("ready");
      expect(new Set(states.map((s) => s.attemptId)).size).toBe(1);
      expect(states.map((s) => s.sequence)).toEqual(states.map((_, i) => i + 1));
      expect(JSON.stringify(packets)).not.toContain(dir);
      expect(diagnostics).toEqual(states);
    } finally {
      store.close();
    }
  });
});
