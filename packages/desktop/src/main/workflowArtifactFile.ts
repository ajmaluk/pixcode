import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getPixCodeDataRootDir } from "@pixcode/services/node";
import type {
  MaterializeWorkflowArtifactFileRequest,
  MaterializeWorkflowArtifactFileResult,
} from "@pixcode/shared";

/**
 * A hosted copy of the dwf artifact "Open as File" (docs/dynamic-workflow/authoring.md "How the user sees them").
 *
 * ⚠ Terminology: artifact = the output of a script published to the user via `artifact.*`, not the engine's `RunSettlement.artifact`.
 *
 * Why does the desktop write a copy itself instead of opening the file in the CLI artifact store:
 *   - store follows the CLI, the CLI of the SSH/WSL/Docker workspace is on another machine;
 *   - Writing store files with an external editor is equivalent to changing a published version under the journal record;
 *   - The protocol must hand over the host path to the renderer.
 * The bytes are the ones the product tab has read, so no protocol or CLI changes are required here.
 */

const WORKFLOW_ARTIFACT_DIR = "workflow-artifacts";

/** Sibling to the byte cap of `artifact.file` (dynamic-workflow/src/facade/artifact-caps.ts). */
export const WORKFLOW_ARTIFACT_FILE_MAX_BYTES = 20 * 1024 * 1024;

const MAX_SEGMENT_LENGTH = 120;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/iu;

/**
 * Drop point: `~/.pixcode/tmp/workflow-artifacts/<runId>-<digest>/<artifactId>-<digest>/v<N>/<name>` (see {@link identitySegment}).
 *
 * **Write only when the path is empty**: The bytes of the first version never change, so the existing copies are either the same bytes, or the user is external
 * Editing in the app - both should be retained, it will still be the same file when opened again. The writing method is "temporary file + link": link is in the target
 * If it already exists, it will fail with EEXIST and will not be overwritten. Therefore, two simultaneous clicks will only result in a complete file, and half of it will be written in one go.
 * A crashed process will not leave half a file on the final path (then it will never be rewritten because it "already exists").
 */
export async function materializeWorkflowArtifactFile(
  payload: MaterializeWorkflowArtifactFileRequest,
): Promise<MaterializeWorkflowArtifactFileResult> {
  const request = parseRequest(payload);
  const dir = join(
    getPixCodeDataRootDir(),
    "tmp",
    WORKFLOW_ARTIFACT_DIR,
    identitySegment(request.runId),
    identitySegment(request.artifactId),
    `v${request.version}`,
  );
  const localPath = join(dir, sanitizeFileName(request.fileName, request.artifactId));

  await mkdir(dir, { recursive: true });
  const temporaryPath = join(dir, `.${randomUUID()}.partial`);
  await writeFile(temporaryPath, request.bytes, { flag: "wx" });
  try {
    await link(temporaryPath, localPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  } finally {
    await unlink(temporaryPath).catch(() => undefined);
  }
  return { localPath };
}

/** The request comes from the renderer (IPC boundary), the shape and upper limit are verified again before hitting the disk. */
function parseRequest(payload: unknown): MaterializeWorkflowArtifactFileRequest {
  const fields = (payload ?? {}) as Partial<
    Record<keyof MaterializeWorkflowArtifactFileRequest, unknown>
  >;
  const { runId, artifactId, version, fileName, bytes } = fields;
  if (
    typeof runId !== "string" ||
    runId.trim().length === 0 ||
    typeof artifactId !== "string" ||
    artifactId.trim().length === 0 ||
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 1 ||
    typeof fileName !== "string" ||
    !(bytes instanceof Uint8Array)
  ) {
    throw new Error("Workflow artifact file request is invalid");
  }
  if (bytes.byteLength > WORKFLOW_ARTIFACT_FILE_MAX_BYTES) {
    throw new Error(
      `Workflow artifact is too large to open as a file (${bytes.byteLength} bytes, cap ${WORKFLOW_ARTIFACT_FILE_MAX_BYTES})`,
    );
  }
  return { runId, artifactId, version, fileName, bytes };
}

/**
 * run/product directory: The cleaned id is readable by humans, and the suffix is ​​a summary of the **original** id to ensure that different ids fall into different directories in the eyes of the engine.
 *
 * Reason for repair (MR !2837 review CR-02): The directory name was only the cleaned id, and the premise of "EEXIST is the same copy" is the path
 * Uniquely corresponds to (run, product, version). Two legal IDs will collide: the file system of macOS/Windows is case-insensitive by default
 * (`Report` and `report`), clean and remove the leading dot (`.notes` and `notes`). After the collision, the file with the same name is hit with EEXIST
 * The other party's copy opens another product, together with the user's edits on it. runId is cast by CLI `dwfrun-<uuid>` and will not be bumped.
 * But the IPC boundary only verifies that it is not empty. The uniqueness of the directory should not depend on that agreement, so the two paragraphs are the same rule.
 */
function identitySegment(id: string): string {
  const digest = createHash("sha256").update(id, "utf8").digest("hex").slice(0, 8);
  return `${sanitizeSegment(id)}-${digest}`;
}

/** Directory fragment (runId/artifactId): Only keep `[A-Za-z0-9._-]`, remove the leading dot (do not keep `.` / `..`, do not make hidden directories). */
function sanitizeSegment(value: string): string {
  const cleaned = value
    .replace(/[^A-Za-z0-9._-]/gu, "_")
    .replace(/^\.+/u, "")
    .slice(0, MAX_SEGMENT_LENGTH);
  return cleaned.length === 0 ? "_" : cleaned;
}

/**
 * File name: Take the last segment (`/` and `\` are both delimiters), replace the illegal characters and control characters of each platform, and retain Unicode
 * and extension - The extension determines which app the system opens with. Remove the leading dot (no hidden files, no `..`) and the trailing dot
 * Dots and spaces (Windows eats them silently), Windows reserved names preceded by `_`. If it is empty after cleaning, use the product id.
 */
function sanitizeFileName(fileName: string, artifactId: string): string {
  const leaf = fileName.split(/[\\/]/u).at(-1) ?? "";
  let cleaned = leaf
    // oxlint-disable-next-line no-control-regex -- the control characters are what are being replaced.
    .replace(/[<>:"|?*\u0000-\u001f]/gu, "_")
    .trim()
    .replace(/^\.+/u, "")
    .replace(/[. ]+$/u, "");
  if (cleaned.length === 0) cleaned = sanitizeSegment(artifactId);
  if (WINDOWS_RESERVED_NAME.test(cleaned)) cleaned = `_${cleaned}`;
  if (cleaned.length > MAX_SEGMENT_LENGTH) {
    const dot = cleaned.lastIndexOf(".");
    const extension = dot > 0 && cleaned.length - dot <= 16 ? cleaned.slice(dot) : "";
    cleaned = cleaned.slice(0, MAX_SEGMENT_LENGTH - extension.length) + extension;
  }
  return cleaned;
}
