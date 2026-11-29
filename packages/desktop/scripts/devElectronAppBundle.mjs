import { access, cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, posix } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const DEV_ELECTRON_PROTOCOL_SCHEME = "pixcode";
export const DEV_ELECTRON_LEGACY_PROTOCOL_SCHEME = "pixcode";
export const DEV_ELECTRON_APP_NAME = "PixCode Dev";
// The development bundle id and the packaging identity have the same origin (bundleId + .development) to avoid the bifurcation of the two sets of brand spellings.
export const DEV_ELECTRON_APP_BUNDLE_ID = "in.uthakkan.pixcode.development";
// For the copy layout version, see the fingerprint description in prepareDevElectronAppBundle.
export const DEV_ELECTRON_BUNDLE_FORMAT = 4;
const execFileAsync = promisify(execFile);

async function signDevElectronApp(appPath) {
  // Starting from Electron 42, the notice requires a valid signature; the original npm runtime signature may be incomplete and must be re-signed after changing the identity.
  // Only the development copy of ignored will be ad-hoc signed, and the official release will still go through the existing certificate and notarization process.
  await execFileAsync("/usr/bin/codesign", [
    "--deep",
    "--force",
    "--sign",
    "-",
    "--preserve-metadata=entitlements,flags,runtime",
    appPath,
  ]);
}

function escapeXml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
}

function replacePlistString(plist, key, value) {
  const pattern = new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*(</string>)`, "u");
  if (!pattern.test(plist)) {
    throw new Error(`Dev Electron Info.plist is missing ${key}`);
  }
  return plist.replace(
    pattern,
    (_match, prefix, suffix) => `${prefix}${escapeXml(value)}${suffix}`,
  );
}

function appendProtocolDeclaration(plist) {
  if (plist.includes(`<string>${DEV_ELECTRON_PROTOCOL_SCHEME}</string>`)) {
    return plist;
  }

  const closingDictIndex = plist.lastIndexOf("</dict>");
  if (closingDictIndex < 0) {
    throw new Error("Dev Electron Info.plist is missing its root dict");
  }

  const protocolDeclaration = `\n\t<key>CFBundleURLTypes</key>\n\t<array>\n\t\t<dict>\n\t\t\t<key>CFBundleURLName</key>\n\t\t\t<string>${DEV_ELECTRON_APP_NAME}</string>\n\t\t\t<key>CFBundleURLSchemes</key>\n\t\t\t<array>\n\t\t\t\t<string>${DEV_ELECTRON_PROTOCOL_SCHEME}</string>\n\t\t\t\t<string>${DEV_ELECTRON_LEGACY_PROTOCOL_SCHEME}</string>\n\t\t\t</array>\n\t\t</dict>\n\t</array>\n`;
  return `${plist.slice(0, closingDictIndex)}${protocolDeclaration}${plist.slice(closingDictIndex)}`;
}

/**
 * Write product identity and pixcode URL scheme for macOS native Dev runtime.
 * Raw Electron's Info.plist does not have CFBundleURLTypes, and the system can only hand over pixcode to
 * com.github.Electron; Only the startup copy is modified here to avoid contaminating Electron in node_modules.
 */
export function patchDevElectronInfoPlist(plist) {
  let patched = replacePlistString(plist, "CFBundleDisplayName", DEV_ELECTRON_APP_NAME);
  patched = replacePlistString(patched, "CFBundleIdentifier", DEV_ELECTRON_APP_BUNDLE_ID);
  patched = replacePlistString(patched, "CFBundleName", DEV_ELECTRON_APP_NAME);
  return appendProtocolDeclaration(patched);
}

export function resolveDevElectronAppBundlePath({ runtimeRoot, electronVersion, arch }) {
  return posix.join(runtimeRoot, `${electronVersion}-${arch}`, `${DEV_ELECTRON_APP_NAME}.app`);
}

export async function prepareDevElectronAppBundle({
  electronAppPath,
  runtimeRoot,
  electronVersion,
  arch,
  signApp = signDevElectronApp,
}) {
  const appPath = resolveDevElectronAppBundlePath({ runtimeRoot, electronVersion, arch });
  const infoPlistPath = posix.join(appPath, "Contents", "Info.plist");
  const sourceExecutablePath = posix.join(electronAppPath, "Contents", "MacOS", "Electron");
  const existingExecutablePath = posix.join(appPath, "Contents", "MacOS", "Electron");
  // The identity fingerprint of the source binary, written outside the .app: putting it in Contents will pollute the bundle structure.
  const sourceStampPath = posix.join(dirname(appPath), ".pixcode-dev-electron-source.json");
  // Reason for repair: Originally, the entire two Electron executable files (each ~100MB+) were read into the memory for equals.
  // Every time dev is started, a full disk read is required. The source binary is decompressed and output by the npm package, and its size+mtime is recorded
  // It can be determined whether recopying is needed, the semantics are equivalent and the overhead is constant level.
  //
  // Do not directly compare the mtime of "source and copy": cp will change mtime even if preserveTimestamps is turned on.
  // By rounding to milliseconds, the sub-millisecond precision of the source is necessarily lost and the two sides are never equal - that's the equivalent of no caching.
  //
  // The format field records the layout version of the copy: incremented when the layout is fixed (such as a symbolic link policy change),
  // This allows existing old copies to be judged to need to be recopied even if the source binary remains unchanged.
  const sourceStats = await stat(sourceExecutablePath).catch(() => undefined);
  const sourceStamp = sourceStats
    ? JSON.stringify({
        format: DEV_ELECTRON_BUNDLE_FORMAT,
        size: sourceStats.size,
        mtimeMs: sourceStats.mtimeMs,
      })
    : undefined;
  let needsCopy = true;
  try {
    const existingInfoPlist = await readFile(infoPlistPath, "utf8");
    await access(existingExecutablePath);
    const existingStamp = await readFile(sourceStampPath, "utf8");
    needsCopy =
      !existingInfoPlist.includes(`<string>${DEV_ELECTRON_APP_BUNDLE_ID}</string>`) ||
      !existingInfoPlist.includes(`<string>${DEV_ELECTRON_PROTOCOL_SCHEME}</string>`) ||
      sourceStamp === undefined ||
      existingStamp !== sourceStamp;
  } catch {
    // The directory does not exist and the source is not the bundle generated by this tool. Please make a complete copy below.
  }

  if (needsCopy) {
    // Only delete the ignored runtime directory generated this time and never touch node_modules or user data.
    await rm(appPath, { recursive: true, force: true });
    await rm(sourceStampPath, { force: true });
    await mkdir(dirname(appPath), { recursive: true });
    // verbatimSymlinks must be turned on: Electron Framework.framework relies on relative symbolic links internally
    // (Resources -> Versions/Current/Resources, Current -> A) Organization. fs.cp defaults to
    // The relative link is rewritten to an absolute path pointing to node_modules. The main process can still read it, but GPU/network
    // The macOS sandbox process is only allowed to read the bundle directory. If you follow the link, it will be blocked. The performance is as follows:
    // "icudtl.dat not found in bundle" then "GPU process isn't usable. Goodbye.".
    await cp(electronAppPath, appPath, { recursive: true, verbatimSymlinks: true });
    const patchedInfoPlist = patchDevElectronInfoPlist(await readFile(infoPlistPath, "utf8"));
    await writeFile(infoPlistPath, patchedInfoPlist, "utf8");
    await signApp(appPath);
    // The fingerprint is written last: if it fails midway, it will still be judged as needing to be recopied next time, and no semi-finished product cache will be left.
    if (sourceStamp !== undefined) await writeFile(sourceStampPath, sourceStamp, "utf8");
  }

  return {
    appPath,
    executablePath: posix.join(appPath, "Contents", "MacOS", "Electron"),
  };
}
