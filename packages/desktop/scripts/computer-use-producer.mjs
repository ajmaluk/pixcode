import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

/**
 * Determine whether the currently installed `@pixcode/pixcode-cua` is a closed source real producer or an open source placeholder package.
 *
 * The closed source build uses the real producer of `packages/pixcode-cua` in the workspace; the open source export replaces the entire directory with a placeholder package.
 * The placeholder package declares `pixcodeCuaPlaceholder: true` in package.json, and all capabilities are fail-closed.
 * The steps in development, construction and packaging only serve real Computer Use (building Helper, temporary plug-in native dependencies,
 * Windows Helper resources and packaged Helper verification) all use this judgment as the gate, skipping when the real producer cannot be detected.
 * The entry into the open source tree cannot fail due to lack of private products. See docs/desktop/computer-use-producer-detection.md for the specification.
 *
 * The build configuration (electron-builder, tsup) is evaluated synchronously. Here, only a small file is read synchronously.
 */
export function readComputerUseProducer({ desktopPackageRoot }) {
  // Find the most recent installation from the desktop package upwards: the closed source hoisted layout is at the repository root, and the open source placeholder package is linked under the desktop package.
  for (let dir = resolve(desktopPackageRoot); ; dir = dirname(dir)) {
    const manifestPath = resolve(dir, "node_modules", "@pixcode", "pixcode-cua", "package.json");
    if (existsSync(manifestPath)) {
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      return {
        installed: true,
        placeholder: manifest.pixcodeCuaPlaceholder === true,
        manifest,
        packageRoot: dirname(manifestPath),
      };
    }
    if (dirname(dir) === dir) return { installed: false, placeholder: false };
  }
}

export function isRealComputerUseProducerInstalled({ desktopPackageRoot }) {
  const producer = readComputerUseProducer({ desktopPackageRoot });
  return producer.installed && !producer.placeholder;
}
