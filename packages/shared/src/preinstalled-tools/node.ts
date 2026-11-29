import { isAbsolute, join } from "node:path";
import {
  preinstalledToolsReleaseSchema,
  preinstalledToolIdSchema,
  type PreinstalledToolsRelease,
} from "@pixcode/shared/preinstalled-tools";

/** Release root is independent of the catalog; Host can inject a fixed directory before resource preparation. */
export function resolvePreinstalledToolsPaths(input: {
  dataRoot: string;
  release: PreinstalledToolsRelease;
}) {
  if (!isAbsolute(input.dataRoot))
    throw new Error("The preinstalled tools data root must be an absolute path");
  const rootDir = join(
    input.dataRoot,
    "preinstalled-tools",
    preinstalledToolsReleaseSchema.parse(input.release),
  );
  return { rootDir, binDir: join(rootDir, "bin"), toolsDir: join(rootDir, "tools") };
}
export function resolvePreinstalledToolsBinDir(input: {
  dataRoot: string;
  release: PreinstalledToolsRelease;
}): string {
  return resolvePreinstalledToolsPaths(input).binDir;
}
/** Each tool only writes its own release point, versions, and staging directory; the bin entry directory is rebuilt uniformly by the coordinator. */
export function resolvePreinstalledToolPaths(input: {
  dataRoot: string;
  release: PreinstalledToolsRelease;
  toolId: string;
}) {
  const paths = resolvePreinstalledToolsPaths(input);
  const rootDir = join(paths.toolsDir, preinstalledToolIdSchema.parse(input.toolId));
  return {
    rootDir,
    binDir: paths.binDir,
    recordPath: join(rootDir, "installation.json"),
    versionsDir: join(rootDir, "versions"),
    stagingDir: join(rootDir, "staging"),
  };
}

export {
  PreinstalledToolRewriteError,
  rewritePreinstalledToolBytes,
} from "#src/preinstalled-tools/rewrite-bytes.js";
