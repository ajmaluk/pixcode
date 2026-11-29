import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import {
  SOURCE_SERVER_RELEASE_DESCRIPTOR_FILE_NAME,
  sourceServerReleaseDescriptorSchema,
} from "@pixcode/shared";

const run = promisify(execFile);

/** Only change the staged archive of this run to create different SHAs for the same version; public release products remain immutable. */
export async function prepareSourceServerUpdateArchive(
  remoteSha: string,
  marker: string,
  options: { desktopRoot?: string } = {},
) {
  const desktopRoot = options.desktopRoot ?? resolve(import.meta.dirname, "../../..");
  const runId = process.env.PIXCODE_E2E_RUN_ID?.trim();
  if (!runId || !/^[a-zA-Z0-9-]+$/u.test(runId))
    throw new Error("Update fixture is missing a safe runId");
  const { version } = JSON.parse(
    await readFile(resolve(desktopRoot, "../../package.json"), "utf8"),
  );
  const releaseDir = join(desktopRoot, ".e2e-cache", runId, "mock-cdn/releases", version);
  const descriptorPath = join(releaseDir, SOURCE_SERVER_RELEASE_DESCRIPTOR_FILE_NAME);
  const descriptor = sourceServerReleaseDescriptorSchema.parse(
    JSON.parse(await readFile(descriptorPath, "utf8")),
  );
  const entry = descriptor.archives.find((item) => item.sha256 === remoteSha);
  if (!entry)
    throw new Error("The update fixture remote SHA is not in this run's release manifest");
  const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
  if (!artifactDir) throw new Error("Update fixture is missing an isolated artifact directory");
  await mkdir(artifactDir, { recursive: true });
  const work = await mkdtemp(join(artifactDir, "release-repack-"));
  const archivePath = join(releaseDir, entry.fileName);
  try {
    await run("tar", ["-xzf", archivePath, "-C", work], { timeout: 300_000 });
    const listing = await run("tar", ["-tzf", archivePath], {
      maxBuffer: 1 << 24,
      timeout: 60_000,
    });
    const top = listing.stdout
      .split("\n")
      .find((line) => line.trim())
      ?.split("/")[0];
    if (!top || top === ".." || top === ".")
      throw new Error("Update fixture archive top-level directory is invalid");
    await writeFile(join(work, top, "runtime/E2E_R3_UPGRADE_MARKER.txt"), `${marker} ${runId}\n`);
    const repacked = join(work, entry.fileName);
    await run("tar", ["-czf", repacked, "-C", work, top], { timeout: 300_000 });
    const hash = createHash("sha256");
    for await (const bytes of createReadStream(repacked)) hash.update(bytes);
    const newSha = hash.digest("hex");
    // The staged file is a hard link and must be unlinked first. The source packages of other cases cannot be written in place.
    await rm(archivePath, { force: true });
    await copyFile(repacked, archivePath);
    entry.sha256 = newSha;
    entry.sizeBytes = (await stat(archivePath)).size;
    await rm(descriptorPath, { force: true });
    await writeFile(descriptorPath, JSON.stringify(descriptor, null, 2));
    return { oldSha: remoteSha, newSha };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
